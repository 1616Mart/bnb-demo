import type { Bot } from "grammy"

import { prisma } from "../airtable-sync.js"

let courierBot: Bot | null = null

export function setCourierBot(bot: Bot | null): void {
  courierBot = bot
}

function escapeMd(text: string): string {
  return text.replace(/([_*\[\]()~`>#+=|{}.!\\-])/g, "\\$1")
}

const ACCESS_PREVIEW_MAX = 80

/**
 * First paragraph (or first line) of accessInfo, trimmed to ACCESS_PREVIEW_MAX
 * chars with ellipsis when longer. Returns null for empty / whitespace-only.
 */
function summarizeAccessInfo(info: string | null): string | null {
  if (!info) return null
  const first = info.split(/\n\s*\n/)[0]?.split("\n")[0]?.trim() ?? ""
  if (first.length === 0) return null
  if (first.length <= ACCESS_PREVIEW_MAX) return first
  return first.slice(0, ACCESS_PREVIEW_MAX - 1).trimEnd() + "…"
}

const ROME_DATE_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Rome",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

const ROME_HOUR_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  hour12: false,
})

const ROME_TIME_FMT = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
})

const ROME_DAY_LABEL_FMT = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  weekday: "long",
  day: "numeric",
  month: "long",
})

function romeMidnightUtc(y: number, m: number, d: number): Date {
  const guess = new Date(Date.UTC(y, m - 1, d, 0, 0, 0))
  const hourStr =
    ROME_HOUR_FMT.formatToParts(guess).find((p) => p.type === "hour")?.value ??
    "0"
  let hour = Number(hourStr)
  if (hour >= 24) hour -= 24
  return new Date(guess.getTime() - hour * 60 * 60 * 1000)
}

function tomorrowRomeWindow(now: Date = new Date()): {
  start: Date
  end: Date
  dateLabel: string
} {
  const [y, m, d] = ROME_DATE_FMT.format(now).split("-").map(Number)
  const start = romeMidnightUtc(y, m, d + 1)
  return {
    start,
    end: romeMidnightUtc(y, m, d + 2),
    dateLabel: ROME_DAY_LABEL_FMT.format(start),
  }
}

export type CourierNotifyResult = {
  candidates: number
  notified: number
  skippedNoTelegram: number
  warnings: string[]
}

export async function runTomorrowCourierNotification(): Promise<CourierNotifyResult> {
  const { start, end, dateLabel } = tomorrowRomeWindow()
  const deliveries = await prisma.delivery.findMany({
    where: {
      scheduledFor: { gte: start, lt: end },
      status: { in: ["SCHEDULED", "PROBLEM"] },
      courierId: { not: null },
    },
    include: {
      courier: {
        select: { id: true, name: true, telegramChatId: true },
      },
      apartment: {
        select: {
          name: true,
          address: true,
          accessInfo: true,
          zone: { select: { name: true } },
        },
      },
    },
    orderBy: { scheduledFor: "asc" },
  })

  type Grouped = {
    courier: { id: string; name: string; telegramChatId: string | null }
    items: Array<{
      scheduledFor: Date
      apartment: {
        name: string
        address: string
        accessInfo: string | null
        zone: { name: string } | null
      }
    }>
  }
  const byCourier = new Map<string, Grouped>()
  for (const d of deliveries) {
    if (!d.courier) continue
    const existing = byCourier.get(d.courier.id)
    const entry: Grouped = existing ?? { courier: d.courier, items: [] }
    entry.items.push({ scheduledFor: d.scheduledFor, apartment: d.apartment })
    if (!existing) byCourier.set(d.courier.id, entry)
  }

  const result: CourierNotifyResult = {
    candidates: byCourier.size,
    notified: 0,
    skippedNoTelegram: 0,
    warnings: [],
  }

  if (!courierBot) {
    result.warnings.push("courier-bot non configurato")
    return result
  }

  for (const { courier, items } of byCourier.values()) {
    if (!courier.telegramChatId) {
      result.skippedNoTelegram++
      result.warnings.push(`${courier.name}: nessun chatId Telegram`)
      continue
    }
    try {
      const lines = [
        `🚚 Buongiorno *${escapeMd(courier.name)}*\\!`,
        "",
        `Hai *${escapeMd(String(items.length))}* consegn${items.length === 1 ? "a" : "e"} per ${escapeMd(dateLabel)}:`,
        "",
      ]
      for (const it of items) {
        const time = ROME_TIME_FMT.format(it.scheduledFor)
        const zone = it.apartment.zone
          ? ` _${escapeMd(it.apartment.zone.name)}_`
          : ""
        lines.push(
          `• ${escapeMd(time)} \\- *${escapeMd(it.apartment.name)}*${zone}`,
        )
        lines.push(`  ${escapeMd(it.apartment.address)}`)
        const accessPreview = summarizeAccessInfo(it.apartment.accessInfo)
        if (accessPreview) {
          lines.push(`  🔑 ${escapeMd(accessPreview)}`)
        } else {
          lines.push(`  _\\(nessuna info di accesso\\)_`)
        }
      }
      lines.push("")
      lines.push("Buon lavoro\\! 💪")
      await courierBot.api.sendMessage(courier.telegramChatId, lines.join("\n"), {
        parse_mode: "MarkdownV2",
      })
      result.notified++
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      result.warnings.push(`${courier.name}: ${msg}`)
    }
  }

  return result
}
