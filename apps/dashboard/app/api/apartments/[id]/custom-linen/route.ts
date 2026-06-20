import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import {
  customLinenItemSchema,
  customLinenUpdateSchema,
  type SerializedCustomLinenItem,
} from "@/lib/schemas/kit"

type RouteContext = { params: Promise<{ id: string }> }

async function loadCustom(
  apartmentId: string,
): Promise<SerializedCustomLinenItem[]> {
  return prisma.customLinenItem.findMany({
    where: { apartmentId },
    select: { id: true, name: true, quantity: true },
    orderBy: { name: "asc" },
  })
}

async function findApartment(id: string) {
  return prisma.apartment.findUnique({ where: { id }, select: { id: true } })
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params
  if (!(await findApartment(id))) {
    return NextResponse.json(
      { success: false, error: "Apartment non trovato" },
      { status: 404 },
    )
  }
  return NextResponse.json({ success: true, data: await loadCustom(id) })
}

export async function POST(request: Request, { params }: RouteContext) {
  const { id } = await params
  if (!(await findApartment(id))) {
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

  const parsed = customLinenItemSchema.safeParse(body)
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
    await prisma.customLinenItem.create({
      data: {
        apartmentId: id,
        name: parsed.data.name,
        quantity: parsed.data.quantity,
      },
    })
    return NextResponse.json({ success: true, data: await loadCustom(id) })
  } catch (err) {
    // Unique violation on (apartmentId, name)
    const message =
      err instanceof Error && err.message.includes("Unique")
        ? "Esiste già una voce con questo nome"
        : err instanceof Error
          ? err.message
          : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 400 },
    )
  }
}

/**
 * Bulk replace: the kit editor sends the full custom set on "Salva tutto".
 * Rows absent from the payload are removed; present rows are upserted by name.
 */
export async function PUT(request: Request, { params }: RouteContext) {
  const { id } = await params
  if (!(await findApartment(id))) {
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

  const parsed = customLinenUpdateSchema.safeParse(body)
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

  // Dedup by name (last write wins).
  const byName = new Map<string, number>()
  for (const item of parsed.data.items) {
    byName.set(item.name, item.quantity)
  }
  const keepNames = Array.from(byName.keys())

  try {
    await prisma.$transaction([
      prisma.customLinenItem.deleteMany({
        where: { apartmentId: id, name: { notIn: keepNames } },
      }),
      ...Array.from(byName.entries()).map(([name, quantity]) =>
        prisma.customLinenItem.upsert({
          where: { apartmentId_name: { apartmentId: id, name } },
          create: { apartmentId: id, name, quantity },
          update: { quantity },
        }),
      ),
    ])
    return NextResponse.json({ success: true, data: await loadCustom(id) })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
