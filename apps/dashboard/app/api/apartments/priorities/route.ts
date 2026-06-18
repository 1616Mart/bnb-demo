import { NextResponse } from "next/server"
import { z } from "zod"

import { prisma } from "@/lib/prisma"
import { revalidateApartments } from "@/lib/revalidate"

const itemSchema = z.object({
  apartmentId: z.string().min(1),
  priority: z.number().int().min(1),
})

const reorderSchema = z.object({
  items: z.array(itemSchema).min(1).max(1000),
})

export async function GET() {
  const apartments = await prisma.apartment.findMany({
    where: { active: true },
    orderBy: [{ priority: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      address: true,
      priority: true,
      zone: { select: { id: true, name: true } },
    },
  })
  return NextResponse.json({ success: true, data: apartments })
}

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { success: false, error: "Body non valido" },
      { status: 400 },
    )
  }

  const parsed = reorderSchema.safeParse(body)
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

  const items = parsed.data.items

  // Validate: unique apartmentIds, unique priorities, contiguous 1..N (no gaps).
  const apartmentIds = new Set<string>()
  const priorities = new Set<number>()
  for (const it of items) {
    if (apartmentIds.has(it.apartmentId)) {
      return NextResponse.json(
        { success: false, error: `apartmentId duplicato: ${it.apartmentId}` },
        { status: 400 },
      )
    }
    if (priorities.has(it.priority)) {
      return NextResponse.json(
        { success: false, error: `priority duplicato: ${it.priority}` },
        { status: 400 },
      )
    }
    apartmentIds.add(it.apartmentId)
    priorities.add(it.priority)
  }
  const maxPriority = Math.max(...items.map((i) => i.priority))
  if (maxPriority > items.length) {
    return NextResponse.json(
      {
        success: false,
        error: `priority fuori range (max ${items.length})`,
      },
      { status: 400 },
    )
  }

  // 2-phase atomic reorder. PostgreSQL allows multiple NULLs in a unique
  // index, so nullifying first lets the per-row updates set unique values
  // without ever colliding mid-transaction.
  try {
    await prisma.$transaction([
      prisma.apartment.updateMany({
        where: { id: { in: Array.from(apartmentIds) } },
        data: { priority: null },
      }),
      ...items.map((it) =>
        prisma.apartment.update({
          where: { id: it.apartmentId },
          data: { priority: it.priority },
        }),
      ),
    ])
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }

  revalidateApartments()
  return NextResponse.json({
    success: true,
    data: { reordered: items.length },
  })
}
