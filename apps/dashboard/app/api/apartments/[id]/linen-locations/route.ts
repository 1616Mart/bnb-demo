import { NextResponse } from "next/server"
import { z } from "zod"

import {
  LINEN_LOCATION_AIRTABLE_COLUMN,
  updateApartmentOnAirtable,
  type ApartmentFields,
} from "@/lib/airtable"
import { prisma } from "@/lib/prisma"
import { revalidateApartments } from "@/lib/revalidate"

const linenLocationsPatchSchema = z.object({
  cleanLinenLocation: z
    .string()
    .max(2000, "Testo troppo lungo (max 2000 caratteri)")
    .nullable(),
  dirtyLinenLocation: z
    .string()
    .max(2000, "Testo troppo lungo (max 2000 caratteri)")
    .nullable(),
})

type RouteContext = { params: Promise<{ id: string }> }

function normalize(s: string | null): string | null {
  if (s === null || s.trim().length === 0) return null
  return s
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const { id } = await params

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { success: false, error: "Body non valido" },
      { status: 400 },
    )
  }

  const parsed = linenLocationsPatchSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: "Validazione fallita",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    )
  }

  const existing = await prisma.apartment.findUnique({
    where: { id },
    select: { id: true, airtableId: true },
  })
  if (!existing) {
    return NextResponse.json(
      { success: false, error: "Apartment non trovato" },
      { status: 404 },
    )
  }

  const cleanLinenLocation = normalize(parsed.data.cleanLinenLocation)
  const dirtyLinenLocation = normalize(parsed.data.dirtyLinenLocation)

  let updated
  try {
    updated = await prisma.apartment.update({
      where: { id },
      data: { cleanLinenLocation, dirtyLinenLocation },
      select: {
        id: true,
        cleanLinenLocation: true,
        dirtyLinenLocation: true,
      },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }

  revalidateApartments()

  // Best-effort write-back Airtable. Empty → "" (Airtable clears the cell).
  let airtableSynced = false
  if (existing.airtableId) {
    const fields: ApartmentFields = {
      [LINEN_LOCATION_AIRTABLE_COLUMN.clean]: cleanLinenLocation ?? "",
      [LINEN_LOCATION_AIRTABLE_COLUMN.dirty]: dirtyLinenLocation ?? "",
    }
    airtableSynced = await updateApartmentOnAirtable(
      existing.airtableId,
      fields,
    )
  }

  return NextResponse.json({
    success: true,
    data: { ...updated, airtableSynced },
  })
}
