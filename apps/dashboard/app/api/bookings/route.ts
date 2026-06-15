import { NextResponse } from "next/server"
import { Prisma } from "@prisma/client"

import { prisma } from "@/lib/prisma"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const fromParam = url.searchParams.get("from")
  const toParam = url.searchParams.get("to")
  const apartmentId = url.searchParams.get("apartmentId")
  const source = url.searchParams.get("source")

  const fromDate = fromParam ? new Date(fromParam) : new Date()
  if (Number.isNaN(fromDate.getTime())) {
    return NextResponse.json({ error: "from non valido" }, { status: 400 })
  }
  const toDefault = new Date(fromDate)
  toDefault.setDate(toDefault.getDate() + 60)
  const toDate = toParam ? new Date(toParam) : toDefault
  if (Number.isNaN(toDate.getTime())) {
    return NextResponse.json({ error: "to non valido" }, { status: 400 })
  }

  const where: Prisma.BookingWhereInput = {
    checkOut: { gte: fromDate },
    checkIn: { lte: toDate },
    status: { not: "CANCELLED" },
  }
  if (apartmentId && apartmentId !== "all") {
    where.apartmentId = apartmentId
  }
  if (source && source !== "all") {
    where.source = source
  }

  const rawBookings = await prisma.booking.findMany({
    where,
    orderBy: { checkIn: "asc" },
    include: { apartment: { select: { id: true, name: true } } },
  })

  const aptMap = new Map<string, { id: string; name: string }>()
  for (const b of rawBookings) aptMap.set(b.apartment.id, b.apartment)
  const apartments = Array.from(aptMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name),
  )

  const bookings = rawBookings.map((b) => ({
    id: b.id,
    apartmentId: b.apartmentId,
    apartmentName: b.apartment.name,
    checkIn: b.checkIn.toISOString(),
    checkOut: b.checkOut.toISOString(),
    source: b.source,
    status: b.status,
    rawSummary: b.rawSummary,
    numGuests: b.numGuests,
  }))

  return NextResponse.json({ bookings, apartments })
}
