import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { revalidateManagers } from "@/lib/revalidate"
import {
  managerSchema,
  type ManagerFormValues,
} from "@/lib/schemas/manager"

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params
  const m = await prisma.manager.findUnique({ where: { id } })
  if (!m) {
    return NextResponse.json(
      { success: false, error: "Manager non trovato" },
      { status: 404 },
    )
  }
  const values: ManagerFormValues = {
    name: m.name,
    phone: m.phone,
    active: m.active,
  }
  return NextResponse.json({
    success: true,
    data: { id: m.id, values, pin: m.pin, telegramChatId: m.telegramChatId },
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
  const parsed = managerSchema.safeParse(body)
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
    await prisma.manager.update({
      where: { id },
      data: { name: data.name, phone: data.phone ?? null, active: data.active },
    })
    revalidateManagers()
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
    await prisma.manager.update({
      where: { id },
      data: { active: false },
    })
    revalidateManagers()
    return NextResponse.json({ success: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
