import { NextResponse } from "next/server"
import { z } from "zod"

import { prisma } from "@/lib/prisma"
import { revalidateApartments } from "@/lib/revalidate"

const checkinPatchSchema = z.object({
  requiresInPersonCheckIn: z.boolean(),
  inPersonCheckInNotes: z
    .string()
    .max(2000, "Testo troppo lungo (max 2000 caratteri)")
    .nullable(),
})

type RouteContext = { params: Promise<{ id: string }> }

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

  const parsed = checkinPatchSchema.safeParse(body)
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
    select: { id: true },
  })
  if (!existing) {
    return NextResponse.json(
      { success: false, error: "Apartment non trovato" },
      { status: 404 },
    )
  }

  const notesRaw = parsed.data.inPersonCheckInNotes
  const inPersonCheckInNotes =
    notesRaw === null || notesRaw.trim().length === 0 ? null : notesRaw

  try {
    const updated = await prisma.apartment.update({
      where: { id },
      data: {
        requiresInPersonCheckIn: parsed.data.requiresInPersonCheckIn,
        inPersonCheckInNotes,
      },
      select: {
        id: true,
        requiresInPersonCheckIn: true,
        inPersonCheckInNotes: true,
      },
    })
    revalidateApartments()
    return NextResponse.json({ success: true, data: updated })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
