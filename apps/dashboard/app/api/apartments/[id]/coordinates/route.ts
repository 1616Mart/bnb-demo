import { NextResponse } from "next/server"
import { z } from "zod"

import { prisma } from "@/lib/prisma"
import { revalidateApartments } from "@/lib/revalidate"

type RouteContext = { params: Promise<{ id: string }> }

const coordinatesSchema = z.object({
  latitude: z.number().finite().min(35).max(48),
  longitude: z.number().finite().min(6).max(19),
})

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

  const parsed = coordinatesSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: "Coordinate non valide (range italiano: lat 35-48, lon 6-19)",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    )
  }
  const { latitude, longitude } = parsed.data

  const existing = await prisma.apartment.findUnique({
    where: { id },
    select: { id: true },
  })
  if (!existing) {
    return NextResponse.json(
      { success: false, error: "Apartment non trovato" },
      { status: 404 },
    )
  }

  const updated = await prisma.apartment.update({
    where: { id },
    data: {
      latitude,
      longitude,
      geocodeStatus: "MANUAL",
    },
    select: {
      id: true,
      name: true,
      address: true,
      latitude: true,
      longitude: true,
      geocodeStatus: true,
      maxGuests: true,
      host: { select: { name: true } },
      zone: { select: { name: true } },
    },
  })

  revalidateApartments()

  return NextResponse.json({ success: true, data: updated })
}
