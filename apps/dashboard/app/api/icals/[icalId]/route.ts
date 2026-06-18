import { NextResponse } from "next/server"
import { Prisma } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import {
  icalUrlPatchSchema,
  type IcalSource,
  type SerializedIcalUrl,
} from "@/lib/schemas/ical-url"

type RouteContext = { params: Promise<{ icalId: string }> }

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

export async function PATCH(request: Request, { params }: RouteContext) {
  const { icalId } = await params

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { success: false, error: "Body non valido" },
      { status: 400 },
    )
  }

  const parsed = icalUrlPatchSchema.safeParse(body)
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
    const updated = await prisma.icalUrl.update({
      where: { id: icalId },
      data: parsed.data,
    })
    return NextResponse.json({ success: true, data: serialize(updated) })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2025") {
        return NextResponse.json(
          { success: false, error: "Feed non trovato" },
          { status: 404 },
        )
      }
      if (err.code === "P2002") {
        return NextResponse.json(
          {
            success: false,
            error: "Esiste già un feed con questa source per l'appartamento",
          },
          { status: 409 },
        )
      }
    }
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const { icalId } = await params
  try {
    await prisma.icalUrl.delete({ where: { id: icalId } })
    return NextResponse.json({ success: true })
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2025"
    ) {
      return NextResponse.json(
        { success: false, error: "Feed non trovato" },
        { status: 404 },
      )
    }
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
