import { TomorrowAssign } from "@/components/tomorrow-assign"
import { prisma } from "@/lib/prisma"
import { romeTimeHHMM, tomorrowRomeWindow } from "@/lib/rome-tz"
import type {
  TomorrowCleaning,
  TomorrowCleaner,
} from "@/lib/schemas/tomorrow"

export const dynamic = "force-dynamic"

export default async function TomorrowPage() {
  const { start, end, dateLabel } = tomorrowRomeWindow()

  const [rawCleanings, rawCleaners] = await Promise.all([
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
    prisma.cleaner.findMany({
      where: { active: true },
      select: {
        id: true,
        name: true,
        telegramChatId: true,
        zones: { select: { zoneId: true } },
      },
      orderBy: { name: "asc" },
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

  const cleaners: TomorrowCleaner[] = rawCleaners.map((c) => ({
    id: c.id,
    name: c.name,
    hasTelegram: Boolean(c.telegramChatId),
    zoneIds: c.zones.map((z) => z.zoneId),
  }))

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-1">
        <h1 className="page-title">Pulizie di domani</h1>
        <p className="text-sm capitalize text-muted-foreground">{dateLabel}</p>
      </header>
      <TomorrowAssign
        initialCleanings={cleanings}
        cleaners={cleaners}
        dateLabel={dateLabel}
      />
    </div>
  )
}
