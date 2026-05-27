import { NextResponse } from "next/server"

import {
  archiveApartment,
  buildAirtableFields,
  updateApartment,
} from "@/lib/airtable"
import { prisma } from "@/lib/prisma"
import { revalidateApartments } from "@/lib/revalidate"
import {
  apartmentSchema,
  EMPTY_ICAL,
  EMPTY_KIT,
  ICAL_SOURCES,
  LINEN_KEYS,
  type ApartmentFormValues,
  type IcalSourceKey,
  type LinenKey,
} from "@/lib/schemas/apartment"

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params

  const apartment = await prisma.apartment.findUnique({
    where: { id },
    include: { kit: true, icalUrls: true },
  })
  if (!apartment) {
    return NextResponse.json(
      { success: false, error: "Apartment non trovato" },
      { status: 404 },
    )
  }

  const kit = { ...EMPTY_KIT }
  for (const item of apartment.kit) {
    if (LINEN_KEYS.includes(item.linenType as LinenKey)) {
      kit[item.linenType as LinenKey] = item.quantity
    }
  }

  const icalUrls = { ...EMPTY_ICAL }
  for (const feed of apartment.icalUrls) {
    if (ICAL_SOURCES.includes(feed.source as IcalSourceKey)) {
      icalUrls[feed.source as IcalSourceKey] = feed.url
    }
  }

  const values: ApartmentFormValues = {
    name: apartment.name,
    address: apartment.address,
    bnbCode: apartment.bnbCode ?? "",
    hostId: apartment.hostId,
    zoneId: apartment.zoneId,
    maxGuests: apartment.maxGuests,
    cleanerNotes: apartment.cleanerNotes,
    kit,
    icalUrls,
  }

  return NextResponse.json({
    success: true,
    data: {
      prismaId: apartment.id,
      airtableId: apartment.airtableId,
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

  const apartment = await prisma.apartment.findUnique({
    where: { id },
    select: { airtableId: true },
  })
  if (!apartment) {
    return NextResponse.json(
      { success: false, error: "Apartment non trovato" },
      { status: 404 },
    )
  }
  if (!apartment.airtableId) {
    return NextResponse.json(
      {
        success: false,
        error: "Apartment senza airtableId — non sincronizzabile",
      },
      { status: 400 },
    )
  }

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
    const record = await updateApartment(apartment.airtableId, fields)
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

export async function DELETE(_request: Request, { params }: RouteContext) {
  const { id } = await params

  const apartment = await prisma.apartment.findUnique({
    where: { id },
    select: { airtableId: true },
  })
  if (!apartment) {
    return NextResponse.json(
      { success: false, error: "Apartment non trovato" },
      { status: 404 },
    )
  }
  if (!apartment.airtableId) {
    return NextResponse.json(
      {
        success: false,
        error: "Apartment senza airtableId — non sincronizzabile",
      },
      { status: 400 },
    )
  }

  try {
    await archiveApartment(apartment.airtableId)
    revalidateApartments()
    return NextResponse.json({ success: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore Airtable"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
