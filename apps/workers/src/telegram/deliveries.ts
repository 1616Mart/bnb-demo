import type { Bot } from "grammy"
import { InlineKeyboard } from "grammy"

import { DeliveryStatus, LinenType } from "@bnb-ops/db"

import { prisma } from "../airtable-sync.js"

const DELIVERY_HOUR = 9 // pulizia/consegna alle 9 del giorno

const LINEN_LABELS: Record<LinenType, string> = {
  LENZUOLO_MATRIMONIALE: "Lenzuolo matrim.",
  LENZUOLO_FRANCESE: "Lenzuolo francese",
  LENZUOLO_SINGOLO: "Lenzuolo singolo",
  FEDERA: "Federa",
  COPRIPIUMINO_MATRIMONIALE: "Copripiumino matrim.",
  COPRIPIUMINO_SINGOLO: "Copripiumino singolo",
  ASCIUGAMANO_DOCCIA: "Asciug. doccia",
  ASCIUGAMANO_VISO: "Asciug. viso",
  ASCIUGAMANO_VISO_PICCOLO: "Asciug. viso p.",
  ASCIUGAMANO_BIDET: "Asciug. bidet",
  SCENDIBAGNO: "Scendibagno",
  TORCIONE_CUCINA: "Torcione cucina",
  CARTA_IGIENICA: "Carta igienica",
}

function escapeMd(text: string): string {
  return text.replace(/([_*\[\]()~`>#+=|{}.!\\-])/g, "\\$1")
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

export type DeliveryGenerationResult = {
  bookingsFound: number
  created: number
  skippedExisting: number
  warnings: string[]
}

/**
 * Per ogni Booking con checkIn = domani, crea una Delivery (status SCHEDULED)
 * se non ne esiste già una per quel (apartmentId, scheduledFor.date).
 */
export async function generateDeliveriesForTomorrow(): Promise<DeliveryGenerationResult> {
  const warnings: string[] = []
  const tomorrow = addDays(startOfDay(new Date()), 1)
  const dayAfter = addDays(tomorrow, 1)
  const scheduledFor = new Date(tomorrow)
  scheduledFor.setHours(DELIVERY_HOUR, 0, 0, 0)

  const bookings = await prisma.booking.findMany({
    where: {
      checkIn: { gte: tomorrow, lt: dayAfter },
      status: "CONFIRMED",
    },
    include: {
      apartment: { select: { id: true, name: true } },
      cleaning: { select: { id: true } },
    },
  })

  let created = 0
  let skippedExisting = 0

  for (const b of bookings) {
    const existing = await prisma.delivery.findFirst({
      where: {
        apartmentId: b.apartmentId,
        scheduledFor: { gte: tomorrow, lt: dayAfter },
      },
      select: { id: true },
    })
    if (existing) {
      skippedExisting++
      continue
    }
    try {
      await prisma.delivery.create({
        data: {
          apartmentId: b.apartmentId,
          cleaningId: b.cleaning?.id ?? null,
          scheduledFor,
          status: DeliveryStatus.SCHEDULED,
        },
      })
      created++
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      warnings.push(`Delivery ${b.apartment.name} creazione fallita: ${msg}`)
    }
  }

  return { bookingsFound: bookings.length, created, skippedExisting, warnings }
}

export type DeliveryNotifyResult = {
  warehouses: number
  deliveries: number
  sent: number
  warnings: string[]
}

type DeliveryWithApt = {
  id: string
  scheduledFor: Date
  status: DeliveryStatus
  apartment: {
    id: string
    name: string
    address: string
    zone: { name: string } | null
    kit: Array<{ linenType: LinenType; quantity: number }>
  }
}

function deliveryKeyboard(deliveryId: string): InlineKeyboard {
  return new InlineKeyboard()
    .text("✅ Consegnato", `dlv:done:${deliveryId}`)
    .row()
    .text("⏭️ Saltato", `dlv:skip:${deliveryId}`)
    .text("⚠️ Problema", `dlv:problem:${deliveryId}`)
}

function formatDeliveryMessage(d: DeliveryWithApt): string {
  const kitLines = d.apartment.kit
    .filter((k) => k.quantity > 0)
    .sort((a, b) => LINEN_LABELS[a.linenType].localeCompare(LINEN_LABELS[b.linenType]))
    .map((k) => `  • ${escapeMd(LINEN_LABELS[k.linenType])}: ${k.quantity}`)
  const lines = [
    `🏠 *${escapeMd(d.apartment.name)}*`,
    `📍 ${escapeMd(d.apartment.address)}`,
    d.apartment.zone ? `🗺️ ${escapeMd(d.apartment.zone.name)}` : "",
    "",
    "📦 *Biancheria*:",
    kitLines.length > 0 ? kitLines.join("\n") : "  _kit vuoto_",
  ].filter(Boolean)
  return lines.join("\n")
}

/**
 * Invia ai magazzinieri connessi la lista delle consegne SCHEDULED di domani.
 */
export async function sendDeliveryListToWarehouses(
  bot: Bot,
): Promise<DeliveryNotifyResult> {
  const warnings: string[] = []
  const tomorrow = addDays(startOfDay(new Date()), 1)
  const dayAfter = addDays(tomorrow, 1)

  const deliveries: DeliveryWithApt[] = await prisma.delivery.findMany({
    where: {
      scheduledFor: { gte: tomorrow, lt: dayAfter },
      status: DeliveryStatus.SCHEDULED,
    },
    orderBy: [{ apartment: { zoneId: "asc" } }, { apartment: { name: "asc" } }],
    select: {
      id: true,
      scheduledFor: true,
      status: true,
      apartment: {
        select: {
          id: true,
          name: true,
          address: true,
          zone: { select: { name: true } },
          kit: { select: { linenType: true, quantity: true } },
        },
      },
    },
  })

  const warehouses = await prisma.warehouse.findMany({
    where: { active: true, telegramChatId: { not: null } },
    select: { id: true, name: true, telegramChatId: true },
  })

  if (warehouses.length === 0 || deliveries.length === 0) {
    return {
      warehouses: warehouses.length,
      deliveries: deliveries.length,
      sent: 0,
      warnings: deliveries.length > 0 ? ["Nessun magazziniere connesso a Telegram"] : [],
    }
  }

  let sent = 0
  for (const w of warehouses) {
    if (!w.telegramChatId) continue
    try {
      await bot.api.sendMessage(
        w.telegramChatId,
        `🌇 *Consegne di domani* \\(${deliveries.length}\\)\nRaggruppate per zona\\.`,
        { parse_mode: "MarkdownV2" },
      )
      for (const d of deliveries) {
        await bot.api.sendMessage(w.telegramChatId, formatDeliveryMessage(d), {
          parse_mode: "MarkdownV2",
          reply_markup: deliveryKeyboard(d.id),
        })
        sent++
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      warnings.push(`Invio a ${w.name} fallito: ${msg}`)
    }
  }
  return {
    warehouses: warehouses.length,
    deliveries: deliveries.length,
    sent,
    warnings,
  }
}
