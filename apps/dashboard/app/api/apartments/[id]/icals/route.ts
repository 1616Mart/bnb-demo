import { NextResponse } from "next/server"
import { Prisma } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import {
  icalUrlSchema,
  type IcalSource,
  type SerializedIcalUrl,
} from "@/lib/schemas/ical-url"

type RouteContext = { params: Promise<{ id: string }> }

function serialize(row: {
  id: string
  source: string
  url: string
  active: boolean
  lastSyncedAt: Date | null
}): SerializedIcalUrl {
  return {
    id: row.id,
    source: row.source as IcalSource,
    url: row.url,
    active: row.active,
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
  }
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
  const rows = await prisma.icalUrl.findMany({
    where: { apartmentId: id },
    orderBy: { source: "asc" },
  })
  return NextResponse.json({ success: true, data: rows.map(serialize) })
}

export async function POST(request: Request, { params }: RouteContext) {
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

  const parsed = icalUrlSchema.safeParse(body)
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
    const created = await prisma.icalUrl.create({
      data: {
        apartmentId: id,
        source: parsed.data.source,
        url: parsed.data.url,
        active: parsed.data.active,
      },
    })
    return NextResponse.json({ success: true, data: serialize(created) })
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return NextResponse.json(
        {
          success: false,
          error: `Esiste già un feed ${parsed.data.source} per questo appartamento`,
        },
        { status: 409 },
      )
    }
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
