import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"

export async function GET() {
  const apartments = await prisma.apartment.findMany({
    where: { active: true },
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
    orderBy: { name: "asc" },
  })

  return NextResponse.json({ success: true, data: apartments })
}
