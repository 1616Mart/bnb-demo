import { NextResponse } from "next/server"
import { z } from "zod"

import { prisma } from "@/lib/prisma"
import { revalidateApartments } from "@/lib/revalidate"

const accessPatchSchema = z.object({
  accessInfo: z
    .string()
    .max(4000, "Testo troppo lungo (max 4000 caratteri)")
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

  const parsed = accessPatchSchema.safeParse(body)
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

  // Normalize: empty/whitespace-only → null.
  const raw = parsed.data.accessInfo
  const accessInfo = raw === null || raw.trim().length === 0 ? null : raw

  try {
    const updated = await prisma.apartment.update({
      where: { id },
      data: { accessInfo },
      select: { id: true, accessInfo: true },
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
