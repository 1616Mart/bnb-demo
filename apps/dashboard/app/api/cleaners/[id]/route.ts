import { NextResponse } from "next/server"

import {
  archiveCleaner,
  buildCleanerAirtableFields,
  updateCleaner,
} from "@/lib/airtable"
import { prisma } from "@/lib/prisma"
import { revalidateCleaners } from "@/lib/revalidate"
import {
  CLEANER_GROUPS,
  cleanerSchema,
  type CleanerFormValues,
  type CleanerGroup,
} from "@/lib/schemas/cleaner"

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params

  const cleaner = await prisma.cleaner.findUnique({
    where: { id },
    include: { zones: { select: { zoneId: true } } },
  })
  if (!cleaner) {
    return NextResponse.json(
      { success: false, error: "Cleaner non trovato" },
      { status: 404 },
    )
  }

  const group = cleaner.cleanerGroup
  const validGroup: CleanerGroup =
    group && (CLEANER_GROUPS as readonly string[]).includes(group)
      ? (group as CleanerGroup)
      : "CONTRATTI"

  const values: CleanerFormValues = {
    name: cleaner.name,
    phone: cleaner.phone,
    cleanerGroup: validGroup,
    active: cleaner.active,
    zoneIds: cleaner.zones.map((z) => z.zoneId),
  }

  return NextResponse.json({
    success: true,
    data: {
      prismaId: cleaner.id,
      airtableId: cleaner.airtableId,
      values,
    },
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

  const parsed = cleanerSchema.safeParse(body)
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

  const cleaner = await prisma.cleaner.findUnique({
    where: { id },
    select: { airtableId: true },
  })
  if (!cleaner) {
    return NextResponse.json(
      { success: false, error: "Cleaner non trovato" },
      { status: 404 },
    )
  }
  if (!cleaner.airtableId) {
    return NextResponse.json(
      {
        success: false,
        error: "Cleaner senza airtableId — non sincronizzabile",
      },
      { status: 400 },
    )
  }

  const allZones = await prisma.zone.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })
  const allZoneNames = allZones.map((z) => z.name)
  const selectedZoneNames = new Set(
    allZones.filter((z) => data.zoneIds.includes(z.id)).map((z) => z.name),
  )

  const fields = buildCleanerAirtableFields({
    name: data.name,
    phone: data.phone ?? null,
    cleanerGroup: data.cleanerGroup,
    selectedZoneNames,
    allZoneNames,
  })

  try {
    const record = await updateCleaner(cleaner.airtableId, fields)
    revalidateCleaners()
    return NextResponse.json({
      success: true,
      data: { airtableId: record.id },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore Airtable"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const { id } = await params

  const cleaner = await prisma.cleaner.findUnique({
    where: { id },
    select: { airtableId: true },
  })
  if (!cleaner) {
    return NextResponse.json(
      { success: false, error: "Cleaner non trovato" },
      { status: 404 },
    )
  }
  if (!cleaner.airtableId) {
    return NextResponse.json(
      {
        success: false,
        error: "Cleaner senza airtableId — non sincronizzabile",
      },
      { status: 400 },
    )
  }

  try {
    await archiveCleaner(cleaner.airtableId)
    revalidateCleaners()
    return NextResponse.json({ success: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore Airtable"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
