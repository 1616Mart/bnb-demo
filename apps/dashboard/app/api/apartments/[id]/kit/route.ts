import { NextResponse } from "next/server"
import type { LinenType as PrismaLinenType } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import {
  buildKitBaseline,
  kitUpdateSchema,
  type SerializedKitItem,
} from "@/lib/schemas/kit"

type RouteContext = { params: Promise<{ id: string }> }

async function loadBaseline(apartmentId: string): Promise<SerializedKitItem[]> {
  const rows = await prisma.kitItem.findMany({
    where: { apartmentId },
    select: { linenType: true, quantity: true },
  })
  return buildKitBaseline(rows)
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params
  const apt = await prisma.apartment.findUnique({
    where: { id },
    select: { id: true },
  })
  if (!apt) {
    return NextResponse.json(
      { success: false, error: "Apartment non trovato" },
      { status: 404 },
    )
  }
  return NextResponse.json({ success: true, data: await loadBaseline(id) })
}

export async function PUT(request: Request, { params }: RouteContext) {
  const { id } = await params
  const apt = await prisma.apartment.findUnique({
    where: { id },
    select: { id: true },
  })
  if (!apt) {
    return NextResponse.json(
      { success: false, error: "Apartment non trovato" },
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

  const parsed = kitUpdateSchema.safeParse(body)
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

  // Dedup any duplicate linenType entries (last write wins).
  const byType = new Map<string, number>()
  for (const item of parsed.data.items) {
    byType.set(item.linenType, item.quantity)
  }

  const toDelete: string[] = []
  const toUpsert: Array<{ linenType: string; quantity: number }> = []
  for (const [linenType, quantity] of byType.entries()) {
    if (quantity === 0) toDelete.push(linenType)
    else toUpsert.push({ linenType, quantity })
  }

  try {
    await prisma.$transaction([
      ...(toDelete.length > 0
        ? [
            prisma.kitItem.deleteMany({
              where: {
                apartmentId: id,
                linenType: { in: toDelete as PrismaLinenType[] },
              },
            }),
          ]
        : []),
      ...toUpsert.map((item) =>
        prisma.kitItem.upsert({
          where: {
            apartmentId_linenType: {
              apartmentId: id,
              linenType: item.linenType as PrismaLinenType,
            },
          },
          create: {
            apartmentId: id,
            linenType: item.linenType as PrismaLinenType,
            quantity: item.quantity,
          },
          update: { quantity: item.quantity },
        }),
      ),
    ])
    return NextResponse.json({ success: true, data: await loadBaseline(id) })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
