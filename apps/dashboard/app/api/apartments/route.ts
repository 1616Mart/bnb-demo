import { NextResponse } from "next/server"

import {
  buildAirtableFields,
  createApartmentOnAirtable,
} from "@/lib/airtable"
import { prisma } from "@/lib/prisma"
import { revalidateApartments } from "@/lib/revalidate"
import {
  apartmentSchema,
  ICAL_SOURCES,
  LINEN_KEYS,
} from "@/lib/schemas/apartment"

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
    select: { id: true, name: true, email: true, phone: true },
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
      select: { id: true, name: true },
    })
    if (!zone) {
      return NextResponse.json(
        { success: false, error: "Zona non trovata" },
        { status: 400 },
      )
    }
    zoneName = zone.name
  }

  const kitToCreate = LINEN_KEYS.filter((k) => data.kit[k] > 0).map((k) => ({
    linenType: k,
    quantity: data.kit[k],
  }))
  const icalToCreate = ICAL_SOURCES.filter(
    (s) => data.icalUrls[s] && data.icalUrls[s].length > 0,
  ).map((s) => ({
    source: s,
    url: data.icalUrls[s],
    active: true,
  }))

  // 1. Scrittura su Postgres (mandatory)
  let apartment
  try {
    apartment = await prisma.apartment.create({
      data: {
        name: data.name,
        address: data.address,
        bnbCode: data.bnbCode,
        hostId: data.hostId,
        zoneId: data.zoneId ?? null,
        maxGuests: data.maxGuests,
        cleanerNotes: data.cleanerNotes ?? null,
        active: true,
        kit: { create: kitToCreate },
        icalUrls: { create: icalToCreate },
      },
      select: { id: true, name: true, address: true },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore Postgres"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }

  // 2. Best-effort Airtable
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

  const airtableResult = await createApartmentOnAirtable(fields)
  if (airtableResult) {
    await prisma.apartment
      .update({
        where: { id: apartment.id },
        data: { airtableId: airtableResult.airtableId },
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : String(err)
        console.warn(
          `[apartments.POST] persist airtableId failed for ${apartment.id}:`,
          message,
        )
      })
  }

  revalidateApartments()
  return NextResponse.json(
    {
      success: true,
      data: {
        id: apartment.id,
        airtableId: airtableResult?.airtableId ?? null,
        airtableSynced: airtableResult !== null,
      },
    },
    { status: 201 },
  )
}
