import { NextResponse } from "next/server"

import { buildAirtableFields, createApartment } from "@/lib/airtable"
import { prisma } from "@/lib/prisma"
import { revalidateApartments } from "@/lib/revalidate"
import { apartmentSchema } from "@/lib/schemas/apartment"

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

  const parsed = apartmentSchema.safeParse(body)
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

  const host = await prisma.host.findUnique({
    where: { id: data.hostId },
    select: { name: true, email: true, phone: true },
  })
  if (!host) {
    return NextResponse.json(
      { success: false, error: "Host non trovato" },
      { status: 400 },
    )
  }

  let zoneName: string | null = null
  if (data.zoneId) {
    const zone = await prisma.zone.findUnique({
      where: { id: data.zoneId },
      select: { name: true },
    })
    if (!zone) {
      return NextResponse.json(
        { success: false, error: "Zona non trovata" },
        { status: 400 },
      )
    }
    zoneName = zone.name
  }

  const fields = buildAirtableFields({
    name: data.name,
    address: data.address,
    bnbCode: data.bnbCode,
    cleanerNotes: data.cleanerNotes ?? null,
    hostName: host.name,
    hostEmail: host.email,
    hostPhone: host.phone,
    zoneName,
    kit: data.kit,
    icalUrls: data.icalUrls,
  })

  try {
    const record = await createApartment(fields)
    revalidateApartments()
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
