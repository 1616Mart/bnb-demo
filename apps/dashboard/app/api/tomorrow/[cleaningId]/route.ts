import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { romeDateAtTime, romeTimeHHMM } from "@/lib/rome-tz"
import { tomorrowPatchSchema } from "@/lib/schemas/tomorrow"

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ cleaningId: string }> },
) {
  const { cleaningId } = await params

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { success: false, error: "Body non valido" },
      { status: 400 },
    )
  }

  const parsed = tomorrowPatchSchema.safeParse(body)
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

  const existing = await prisma.cleaning.findUnique({
    where: { id: cleaningId },
    select: { id: true, scheduledFor: true },
  })
  if (!existing) {
    return NextResponse.json(
      { success: false, error: "Cleaning non trovata" },
      { status: 404 },
    )
  }

  const { cleanerId, time } = parsed.data
  const data: { cleanerId: string | null; scheduledFor?: Date } = {
    cleanerId,
  }
  if (time !== null) {
    const [hh, mm] = time.split(":").map(Number)
    data.scheduledFor = romeDateAtTime(existing.scheduledFor, hh, mm)
  }

  try {
    const updated = await prisma.cleaning.update({
      where: { id: cleaningId },
      data,
      include: {
        cleaner: { select: { name: true } },
      },
    })
    return NextResponse.json({
      success: true,
      data: {
        cleanerName: updated.cleaner?.name ?? null,
        scheduledFor: updated.scheduledFor.toISOString(),
        time: romeTimeHHMM(updated.scheduledFor),
      },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
