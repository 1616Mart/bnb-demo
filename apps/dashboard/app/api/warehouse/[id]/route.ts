import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { revalidateWarehouse } from "@/lib/revalidate"
import {
  warehouseSchema,
  type WarehouseFormValues,
} from "@/lib/schemas/warehouse"

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params
  const w = await prisma.warehouse.findUnique({ where: { id } })
  if (!w) {
    return NextResponse.json(
      { success: false, error: "Magazziniere non trovato" },
      { status: 404 },
    )
  }
  const values: WarehouseFormValues = {
    name: w.name,
    phone: w.phone,
    active: w.active,
  }
  return NextResponse.json({
    success: true,
    data: { id: w.id, values, pin: w.pin, telegramChatId: w.telegramChatId },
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
  const parsed = warehouseSchema.safeParse(body)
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
    await prisma.warehouse.update({
      where: { id },
      data: { name: data.name, phone: data.phone ?? null, active: data.active },
    })
    revalidateWarehouse()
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
    await prisma.warehouse.update({
      where: { id },
      data: { active: false },
    })
    revalidateWarehouse()
    return NextResponse.json({ success: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
