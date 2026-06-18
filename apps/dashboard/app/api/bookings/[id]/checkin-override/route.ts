import { NextResponse } from "next/server"
import { z } from "zod"

import { prisma } from "@/lib/prisma"
import { revalidateApartments } from "@/lib/revalidate"

const overridePatchSchema = z.object({
  inPersonCheckInOverride: z.boolean().nullable(),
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

  const parsed = overridePatchSchema.safeParse(body)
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

  const existing = await prisma.booking.findUnique({
    where: { id },
    select: { id: true },
  })
  if (!existing) {
    return NextResponse.json(
      { success: false, error: "Booking non trovato" },
      { status: 404 },
    )
  }

  try {
    const updated = await prisma.booking.update({
      where: { id },
      data: { inPersonCheckInOverride: parsed.data.inPersonCheckInOverride },
      select: { id: true, inPersonCheckInOverride: true },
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
