import type { Bot } from "grammy"

import { prisma } from "../airtable-sync.js"
import { sendTomorrowSchedule } from "./cleaner-bot.js"

export type TomorrowNotifyResult = {
  candidates: number
  notified: number
  skippedNoTelegram: number
  warnings: string[]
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

function romeMidnightUtc(y: number, m: number, d: number): Date {
  const guess = new Date(Date.UTC(y, m - 1, d, 0, 0, 0))
  const hourStr =
    ROME_HOUR_FMT.formatToParts(guess).find((p) => p.type === "hour")?.value ?? "0"
  let hour = Number(hourStr)
  if (hour >= 24) hour -= 24
  return new Date(guess.getTime() - hour * 60 * 60 * 1000)
}

function tomorrowRomeWindow(now: Date = new Date()): { start: Date; end: Date } {
  const [y, m, d] = ROME_DATE_FMT.format(now).split("-").map(Number)
  return {
    start: romeMidnightUtc(y, m, d + 1),
    end: romeMidnightUtc(y, m, d + 2),
  }
}

export async function runTomorrowNotification(
  bot: Bot,
): Promise<TomorrowNotifyResult> {
  const { start, end } = tomorrowRomeWindow()
  const cleanings = await prisma.cleaning.findMany({
    where: {
      scheduledFor: { gte: start, lt: end },
      status: { in: ["SCHEDULED", "IN_PROGRESS"] },
      cleanerId: { not: null },
    },
    include: {
      cleaner: {
        select: { id: true, name: true, telegramChatId: true },
      },
      apartment: { select: { name: true, address: true } },
    },
    orderBy: { scheduledFor: "asc" },
  })

  type Grouped = {
    cleaner: { id: string; name: string; telegramChatId: string | null }
    items: Array<{
      scheduledFor: Date
      apartment: { name: string; address: string }
    }>
  }
  const byCleaner = new Map<string, Grouped>()
  for (const c of cleanings) {
    if (!c.cleaner) continue
    const existing = byCleaner.get(c.cleaner.id)
    const entry: Grouped =
      existing ?? { cleaner: c.cleaner, items: [] }
    entry.items.push({ scheduledFor: c.scheduledFor, apartment: c.apartment })
    if (!existing) byCleaner.set(c.cleaner.id, entry)
  }

  const result: TomorrowNotifyResult = {
    candidates: byCleaner.size,
    notified: 0,
    skippedNoTelegram: 0,
    warnings: [],
  }

  for (const { cleaner, items } of byCleaner.values()) {
    if (!cleaner.telegramChatId) {
      result.skippedNoTelegram++
      result.warnings.push(`${cleaner.name}: nessun chatId Telegram`)
      continue
    }
    const res = await sendTomorrowSchedule(bot, cleaner, items)
    if (res.error) {
      result.warnings.push(`${cleaner.name}: ${res.error}`)
    } else if (res.sent > 0) {
      result.notified++
    }
  }

  return result
}
