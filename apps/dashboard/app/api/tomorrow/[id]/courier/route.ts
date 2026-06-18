import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { tomorrowCourierPatchSchema } from "@/lib/schemas/tomorrow"

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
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

  const parsed = tomorrowCourierPatchSchema.safeParse(body)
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

  const existing = await prisma.delivery.findUnique({
    where: { id },
    select: { id: true },
  })
  if (!existing) {
    return NextResponse.json(
      { success: false, error: "Consegna non trovata" },
      { status: 404 },
    )
  }

  try {
    const updated = await prisma.delivery.update({
      where: { id },
      data: { courierId: parsed.data.courierId },
      include: { courier: { select: { name: true } } },
    })
    return NextResponse.json({
      success: true,
      data: { courierName: updated.courier?.name ?? null },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
