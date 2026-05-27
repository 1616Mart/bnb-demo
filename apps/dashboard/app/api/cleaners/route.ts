import { NextResponse } from "next/server"

import { buildCleanerAirtableFields, createCleaner } from "@/lib/airtable"
import { prisma } from "@/lib/prisma"
import { revalidateCleaners } from "@/lib/revalidate"
import { cleanerSchema } from "@/lib/schemas/cleaner"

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
    const record = await createCleaner(fields)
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
