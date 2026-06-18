import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { romeTimeHHMM, tomorrowRomeWindow } from "@/lib/rome-tz"
import type {
  TomorrowCleaning,
  TomorrowDelivery,
} from "@/lib/schemas/tomorrow"

export async function GET() {
  const { start, end } = tomorrowRomeWindow()

  const [rawCleanings, rawDeliveries] = await Promise.all([
    prisma.cleaning.findMany({
      where: {
        scheduledFor: { gte: start, lt: end },
        status: { in: ["SCHEDULED", "IN_PROGRESS"] },
      },
      include: {
        apartment: {
          select: {
            id: true,
            name: true,
            address: true,
            zone: { select: { id: true, name: true } },
          },
        },
        cleaner: { select: { id: true, name: true } },
      },
      orderBy: [{ apartment: { name: "asc" } }],
    }),
    prisma.delivery.findMany({
      where: {
        scheduledFor: { gte: start, lt: end },
        status: { in: ["SCHEDULED", "PROBLEM"] },
      },
      include: {
        apartment: {
          select: {
            id: true,
            name: true,
            address: true,
            zone: { select: { id: true, name: true } },
          },
        },
        courier: { select: { id: true, name: true } },
      },
      orderBy: [{ apartment: { name: "asc" } }],
    }),
  ])

  const cleanings: TomorrowCleaning[] = rawCleanings.map((c) => ({
    id: c.id,
    apartmentId: c.apartment.id,
    apartmentName: c.apartment.name,
    apartmentAddress: c.apartment.address,
    zoneId: c.apartment.zone?.id ?? null,
    zoneName: c.apartment.zone?.name ?? null,
    cleanerId: c.cleaner?.id ?? null,
    cleanerName: c.cleaner?.name ?? null,
    scheduledFor: c.scheduledFor.toISOString(),
    time: romeTimeHHMM(c.scheduledFor),
  }))

  const deliveries: TomorrowDelivery[] = rawDeliveries.map((d) => ({
    id: d.id,
    apartmentId: d.apartment.id,
    apartmentName: d.apartment.name,
    apartmentAddress: d.apartment.address,
    zoneId: d.apartment.zone?.id ?? null,
    zoneName: d.apartment.zone?.name ?? null,
    courierId: d.courier?.id ?? null,
    courierName: d.courier?.name ?? null,
    scheduledFor: d.scheduledFor.toISOString(),
    time: romeTimeHHMM(d.scheduledFor),
  }))

  return NextResponse.json({
    success: true,
    data: { cleanings, deliveries },
  })
}
