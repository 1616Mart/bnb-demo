import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { romeTimeHHMM, tomorrowRomeWindow } from "@/lib/rome-tz"
import type { TomorrowCleaning } from "@/lib/schemas/tomorrow"

export async function GET() {
  const { start, end } = tomorrowRomeWindow()

  const raw = await prisma.cleaning.findMany({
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
  })

  const data: TomorrowCleaning[] = raw.map((c) => ({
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

  return NextResponse.json({ success: true, data })
}
