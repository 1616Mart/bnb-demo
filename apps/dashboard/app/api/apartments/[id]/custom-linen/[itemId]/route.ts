import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import {
  customLinenPatchSchema,
  type SerializedCustomLinenItem,
} from "@/lib/schemas/kit"

type RouteContext = { params: Promise<{ id: string; itemId: string }> }

async function loadCustom(
  apartmentId: string,
): Promise<SerializedCustomLinenItem[]> {
  return prisma.customLinenItem.findMany({
    where: { apartmentId },
    select: { id: true, name: true, quantity: true },
    orderBy: { name: "asc" },
  })
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const { id, itemId } = await params

  const existing = await prisma.customLinenItem.findUnique({
    where: { id: itemId },
    select: { id: true, apartmentId: true },
  })
  if (!existing || existing.apartmentId !== id) {
    return NextResponse.json(
      { success: false, error: "Voce non trovata" },
      { status: 404 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { success: false, error: "Body non valido" },
      { status: 400 },
    )
  }

  const parsed = customLinenPatchSchema.safeParse(body)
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

  try {
    await prisma.customLinenItem.update({
      where: { id: itemId },
      data: { quantity: parsed.data.quantity },
    })
    return NextResponse.json({ success: true, data: await loadCustom(id) })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const { id, itemId } = await params

  const existing = await prisma.customLinenItem.findUnique({
    where: { id: itemId },
    select: { id: true, apartmentId: true },
  })
  if (!existing || existing.apartmentId !== id) {
    return NextResponse.json(
      { success: false, error: "Voce non trovata" },
      { status: 404 },
    )
  }

  try {
    await prisma.customLinenItem.delete({ where: { id: itemId } })
    return NextResponse.json({ success: true, data: await loadCustom(id) })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
