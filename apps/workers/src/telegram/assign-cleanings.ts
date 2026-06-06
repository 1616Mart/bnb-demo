import { CleaningStatus } from "@bnb-ops/db"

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
 * Carica tutte le CleanerAbsence attive nel range [from..to] e ritorna una
 * funzione che dice se un certo cleaner è assente in una certa data.
 */
async function buildAbsenceChecker(from: Date, to: Date) {
  const absences = await prisma.cleanerAbsence.findMany({
    where: {
      dateFrom: { lte: to },
      dateTo: { gte: from },
    },
    select: { cleanerId: true, dateFrom: true, dateTo: true },
  })
  const byCleaner = new Map<string, Array<{ from: Date; to: Date }>>()
  for (const a of absences) {
    const list = byCleaner.get(a.cleanerId) ?? []
    list.push({ from: a.dateFrom, to: a.dateTo })
    byCleaner.set(a.cleanerId, list)
  }
  return (cleanerId: string, when: Date): boolean => {
    const ranges = byCleaner.get(cleanerId)
    if (!ranges) return false
    return ranges.some((r) => r.from <= when && r.to >= when)
  }
}

/**
 * Assegna le pulizie SCHEDULED senza cleaner nei prossimi 7 giorni,
 * bilanciando il carico tra i cleaner attivi della zona dell'apt e
 * escludendo i cleaner con CleanerAbsence attivo nella data della pulizia.
 */
export async function assignDailyCleanings(): Promise<AssignmentResult> {
  const warnings: string[] = []
  const today = startOfDay(new Date())
  const horizon = addDays(today, ASSIGN_HORIZON_DAYS)

  const isAbsent = await buildAbsenceChecker(today, horizon)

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

    // Filtra i cleaner assenti nella data specifica della pulizia
    const available = zoneCleaners.filter(
      (c) => !isAbsent(c.id, cleaning.scheduledFor),
    )

    if (available.length === 0) {
      skippedNoCleaner++
      warnings.push(
        `Cleaning ${cleaning.id} (${cleaning.apartment.name}): nessun cleaner disponibile nella zona (zoneCleaners=${zoneCleaners.length}, absent=${zoneCleaners.length - available.length})`,
      )
      continue
    }

    available.sort((a, b) => {
      const aw = (workload.get(a.id) ?? 0) + a._count.cleanings
      const bw = (workload.get(b.id) ?? 0) + b._count.cleanings
      if (aw !== bw) return aw - bw
      return a.name.localeCompare(b.name)
    })

    const chosen = available[0]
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

export type ReassignDetail = {
  cleaningId: string
  apartmentName: string
  scheduledFor: Date
  newCleanerName: string | null
}

export type ReassignResult = {
  unassigned: number
  reassigned: number
  orphan: number
  details: ReassignDetail[]
}

/**
 * Quando il manager segnala l'assenza di un cleaner:
 * 1. Toglie cleanerId dalle sue Cleaning SCHEDULED nel range
 * 2. Rilancia assignDailyCleanings() per riassegnare
 * 3. Ritorna report dettagliato
 */
export async function reassignCleaningsForAbsentCleaner(params: {
  cleanerId: string
  dateFrom: Date
  dateTo: Date
}): Promise<ReassignResult> {
  const { cleanerId, dateFrom, dateTo } = params

  // 1. Snapshot delle cleaning da liberare
  const toUnassign = await prisma.cleaning.findMany({
    where: {
      cleanerId,
      status: CleaningStatus.SCHEDULED,
      scheduledFor: { gte: dateFrom, lte: dateTo },
    },
    select: {
      id: true,
      scheduledFor: true,
      apartment: { select: { name: true } },
    },
  })

  if (toUnassign.length === 0) {
    return { unassigned: 0, reassigned: 0, orphan: 0, details: [] }
  }

  const ids = toUnassign.map((c) => c.id)

  // 2. Sgancia cleanerId in transazione
  await prisma.cleaning.updateMany({
    where: { id: { in: ids } },
    data: { cleanerId: null },
  })

  // 3. Rilancia il bilanciamento (l'assenza dovrebbe già essere in DB,
  //    quindi il filtro escluderà automaticamente il cleaner sgancia​to)
  await assignDailyCleanings()

  // 4. Rileggi lo stato corrente per il report
  const after = await prisma.cleaning.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      scheduledFor: true,
      cleanerId: true,
      apartment: { select: { name: true } },
      cleaner: { select: { name: true } },
    },
  })

  const details: ReassignDetail[] = after.map((c) => ({
    cleaningId: c.id,
    apartmentName: c.apartment.name,
    scheduledFor: c.scheduledFor,
    newCleanerName: c.cleaner?.name ?? null,
  }))

  const reassigned = details.filter((d) => d.newCleanerName != null).length
  const orphan = details.filter((d) => d.newCleanerName == null).length

  return {
    unassigned: toUnassign.length,
    reassigned,
    orphan,
    details,
  }
}
