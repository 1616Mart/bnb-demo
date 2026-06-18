import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { revalidateCouriers } from "@/lib/revalidate"
import {
  courierSchema,
  type CourierFormValues,
} from "@/lib/schemas/courier"

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params
  const c = await prisma.courier.findUnique({ where: { id } })
  if (!c) {
    return NextResponse.json(
      { success: false, error: "Fattorino non trovato" },
      { status: 404 },
    )
  }
  const values: CourierFormValues = {
    name: c.name,
    phone: c.phone,
    active: c.active,
  }
  return NextResponse.json({
    success: true,
    data: { id: c.id, values, pin: c.pin, telegramChatId: c.telegramChatId },
  })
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
  const parsed = courierSchema.safeParse(body)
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
  const data = parsed.data
  try {
    await prisma.courier.update({
      where: { id },
      data: { name: data.name, phone: data.phone ?? null, active: data.active },
    })
    revalidateCouriers()
    return NextResponse.json({ success: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const { id } = await params
  try {
    // Hard delete: Delivery.courierId is ON DELETE SET NULL, so existing
    // deliveries lose the reference but stay around.
    await prisma.courier.delete({ where: { id } })
    revalidateCouriers()
    return NextResponse.json({ success: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
