import type { Bot } from "grammy"

import { DeliveryStatus, LinenType } from "@bnb-ops/db"

import { prisma } from "../airtable-sync.js"

const DELIVERY_HOUR = 9
const TELEGRAM_MAX_LEN = 3800

const LINEN_LABELS: Record<LinenType, string> = {
  LENZUOLO_MATRIMONIALE: "lenzuolo matrimoniale",
  LENZUOLO_FRANCESE: "lenzuolo francese",
  LENZUOLO_SINGOLO: "lenzuolo singolo",
  FEDERA: "federa",
  COPRIPIUMINO_MATRIMONIALE: "copripiumino matrimoniale",
  COPRIPIUMINO_SINGOLO: "copripiumino singolo",
  ASCIUGAMANO_DOCCIA: "asciugamano doccia",
  ASCIUGAMANO_VISO: "asciugamano viso",
  ASCIUGAMANO_VISO_PICCOLO: "asciugamano viso piccolo",
  ASCIUGAMANO_BIDET: "asciugamano bidet",
  SCENDIBAGNO: "scendibagno",
  TORCIONE_CUCINA: "torcione cucina",
  CARTA_IGIENICA: "carta igienica",
}

const DATE_FMT = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  weekday: "long",
  day: "numeric",
  month: "long",
})

export type DeliveryReportResult = {
  apartmentsCount: number
  totalItems: number
  warehousesNotified: number
  messagesSent: number
  deliveriesCreated: number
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

function scheduledForOf(forDate: Date): Date {
  const x = new Date(forDate)
  x.setHours(DELIVERY_HOUR, 0, 0, 0)
  return x
}

function formatDateHeader(d: Date): string {
  const formatted = DATE_FMT.format(d)
  return formatted.charAt(0).toUpperCase() + formatted.slice(1)
}

function pluralize(label: string, qty: number): string {
  if (qty === 1) return label
  if (label.endsWith("a")) return label.slice(0, -1) + "e"
  if (label.endsWith("o")) return label.slice(0, -1) + "i"
  if (label.endsWith("e")) return label.slice(0, -1) + "i"
  return label
}

type ApartmentEntry = {
  id: string
  name: string
  maxGuests: number
  zoneName: string
  kit: Map<LinenType, number>
}

function splitMessages(lines: string[]): string[] {
  const chunks: string[] = []
  let current: string[] = []
  let currentLen = 0
  for (const line of lines) {
    const lineLen = line.length + 1
    if (currentLen + lineLen > TELEGRAM_MAX_LEN && current.length > 0) {
      chunks.push(current.join("\n"))
      current = []
      currentLen = 0
    }
    current.push(line)
    currentLen += lineLen
  }
  if (current.length > 0) chunks.push(current.join("\n"))
  return chunks
}

/**
 * Genera il report serale per il magazziniere:
 * 1. Trova le cleaning assegnate per forDate
 * 2. Crea i record Delivery (idempotente via @@unique)
 * 3. Costruisce e invia un messaggio strutturato (per zona + totale) a tutti
 *    i Warehouse attivi con telegramChatId
 */
export async function generateDeliveryReport(
  forDate: Date,
  bot?: Bot,
): Promise<DeliveryReportResult> {
  const warnings: string[] = []
  const day = startOfDay(forDate)
  const nextDay = addDays(day, 1)
  const scheduledFor = scheduledForOf(day)

  const cleanings = await prisma.cleaning.findMany({
    where: {
      cleanerId: { not: null },
      scheduledFor: { gte: day, lt: nextDay },
      status: { in: ["SCHEDULED", "IN_PROGRESS"] },
    },
    select: {
      apartmentId: true,
      apartment: {
        select: {
          id: true,
          name: true,
          maxGuests: true,
          zone: { select: { name: true } },
          kit: { select: { linenType: true, quantity: true } },
        },
      },
    },
    orderBy: [
      { apartment: { zoneId: "asc" } },
      { apartment: { name: "asc" } },
    ],
  })

  const apartments = new Map<string, ApartmentEntry>()
  for (const c of cleanings) {
    const apt = c.apartment
    if (apartments.has(apt.id)) continue
    const kit = new Map<LinenType, number>()
    for (const k of apt.kit) {
      if (k.quantity > 0) kit.set(k.linenType, k.quantity)
    }
    apartments.set(apt.id, {
      id: apt.id,
      name: apt.name,
      maxGuests: apt.maxGuests,
      zoneName: apt.zone?.name ?? "Senza zona",
      kit,
    })
  }

  const apartmentsList = Array.from(apartments.values())

  // Default warehouseId = il primo magazziniere attivo (single-warehouse assumption)
  const defaultWarehouse = await prisma.warehouse.findFirst({
    where: { active: true },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  })

  let deliveriesCreated = 0
  for (const apt of apartmentsList) {
    try {
      const upserted = await prisma.delivery.upsert({
        where: {
          scheduledFor_apartmentId: {
            scheduledFor,
            apartmentId: apt.id,
          },
        },
        create: {
          scheduledFor,
          apartmentId: apt.id,
          warehouseId: defaultWarehouse?.id ?? null,
          status: DeliveryStatus.SCHEDULED,
        },
        update: {},
        select: { id: true, createdAt: true, updatedAt: true },
      })
      if (
        upserted.createdAt.getTime() === upserted.updatedAt.getTime()
      ) {
        deliveriesCreated++
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      warnings.push(`delivery upsert failed for ${apt.name}: ${msg}`)
    }
  }

  // Group by zone
  const byZone = new Map<string, ApartmentEntry[]>()
  for (const apt of apartmentsList) {
    const list = byZone.get(apt.zoneName) ?? []
    list.push(apt)
    byZone.set(apt.zoneName, list)
  }

  // Build totals
  const totals = new Map<LinenType, number>()
  for (const apt of apartmentsList) {
    for (const [t, q] of apt.kit) {
      totals.set(t, (totals.get(t) ?? 0) + q)
    }
  }
  const totalItems = Array.from(totals.values()).reduce((a, b) => a + b, 0)

  // Build message lines
  const lines: string[] = []
  lines.push("📦 *Cosa preparare per domani*")
  lines.push(`📅 ${formatDateHeader(day)}`)
  lines.push("")

  const zoneNamesSorted = Array.from(byZone.keys()).sort((a, b) =>
    a.localeCompare(b),
  )
  for (const zone of zoneNamesSorted) {
    const apts = byZone.get(zone)!
    lines.push(`━━━ ${zone.toUpperCase()} (${apts.length} apt) ━━━`)
    lines.push("")
    for (const apt of apts) {
      lines.push(
        `🏠 *${apt.name}* — ${apt.maxGuests} ospit${apt.maxGuests === 1 ? "e" : "i"}`,
      )
      const items = Array.from(apt.kit.entries()).sort((a, b) =>
        LINEN_LABELS[a[0]].localeCompare(LINEN_LABELS[b[0]]),
      )
      if (items.length === 0) {
        lines.push("   _(kit vuoto)_")
      } else {
        for (const [t, q] of items) {
          lines.push(`   • ${q} ${pluralize(LINEN_LABELS[t], q)}`)
        }
      }
      lines.push("")
    }
  }

  lines.push("━━━ TOTALE COMPLESSIVO ━━━")
  lines.push("")
  const totalEntries = Array.from(totals.entries()).sort((a, b) =>
    LINEN_LABELS[a[0]].localeCompare(LINEN_LABELS[b[0]]),
  )
  if (totalEntries.length === 0) {
    lines.push("_(nessun item)_")
  } else {
    for (const [t, q] of totalEntries) {
      lines.push(`- ${q} ${pluralize(LINEN_LABELS[t], q)}`)
    }
  }
  lines.push("")
  lines.push("Usa /consegne per confermare ogni fermata durante il giro.")

  const messages = splitMessages(lines)

  let warehousesNotified = 0
  let messagesSent = 0
  if (bot && apartmentsList.length > 0) {
    const warehouses = await prisma.warehouse.findMany({
      where: { active: true, telegramChatId: { not: null } },
      select: { id: true, name: true, telegramChatId: true },
    })
    for (const wh of warehouses) {
      if (!wh.telegramChatId) continue
      try {
        for (const msg of messages) {
          await bot.api.sendMessage(wh.telegramChatId, msg, {
            parse_mode: "Markdown",
          })
          messagesSent++
        }
        warehousesNotified++
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        warnings.push(`send to warehouse ${wh.name} failed: ${msg}`)
      }
    }
  }

  return {
    apartmentsCount: apartmentsList.length,
    totalItems,
    warehousesNotified,
    messagesSent,
    deliveriesCreated,
    warnings,
  }
}
