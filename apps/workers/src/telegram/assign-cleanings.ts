import { prisma } from "../airtable-sync.js"

export type AssignmentResult = {
  candidates: number
  assigned: number
  skippedNoZone: number
  skippedNoCleaner: number
  warnings: string[]
}

function startOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

const ASSIGN_HORIZON_DAYS = 7

/**
 * Assegna le pulizie SCHEDULED senza cleaner nei prossimi 7 giorni,
 * bilanciando il carico tra i cleaner attivi della zona dell'apt.
 */
export async function assignDailyCleanings(): Promise<AssignmentResult> {
  const warnings: string[] = []
  const today = startOfDay(new Date())
  const horizon = addDays(today, ASSIGN_HORIZON_DAYS)

  const unassigned = await prisma.cleaning.findMany({
    where: {
      cleanerId: null,
      status: "SCHEDULED",
      scheduledFor: { gte: today, lt: horizon },
    },
    include: {
      apartment: { select: { id: true, name: true, zoneId: true } },
    },
    orderBy: { scheduledFor: "asc" },
  })

  let assigned = 0
  let skippedNoZone = 0
  let skippedNoCleaner = 0

  // workload counter per cleaner (mantiene aggiornato durante l'iterazione)
  const workload = new Map<string, number>()

  for (const cleaning of unassigned) {
    const zoneId = cleaning.apartment.zoneId
    if (!zoneId) {
      skippedNoZone++
      warnings.push(
        `Cleaning ${cleaning.id} (${cleaning.apartment.name}): apt senza zona`,
      )
      continue
    }

    const zoneCleaners = await prisma.cleaner.findMany({
      where: {
        active: true,
        zones: { some: { zoneId } },
      },
      select: {
        id: true,
        name: true,
        _count: {
          select: {
            cleanings: {
              where: {
                status: { in: ["SCHEDULED", "IN_PROGRESS"] },
                scheduledFor: { gte: today, lt: horizon },
              },
            },
          },
        },
      },
    })

    if (zoneCleaners.length === 0) {
      skippedNoCleaner++
      warnings.push(
        `Cleaning ${cleaning.id} (${cleaning.apartment.name}): nessun cleaner attivo nella zona`,
      )
      continue
    }

    // ordina per workload corrente (incluso ciò che abbiamo già assegnato in questo run)
    zoneCleaners.sort((a, b) => {
      const aw = (workload.get(a.id) ?? 0) + a._count.cleanings
      const bw = (workload.get(b.id) ?? 0) + b._count.cleanings
      if (aw !== bw) return aw - bw
      return a.name.localeCompare(b.name)
    })

    const chosen = zoneCleaners[0]
    await prisma.cleaning.update({
      where: { id: cleaning.id },
      data: { cleanerId: chosen.id },
    })
    workload.set(chosen.id, (workload.get(chosen.id) ?? 0) + 1)
    assigned++
  }

  return {
    candidates: unassigned.length,
    assigned,
    skippedNoZone,
    skippedNoCleaner,
    warnings,
  }
}
