import {
  Bot,
  type Context,
  GrammyError,
  HttpError,
  InlineKeyboard,
} from "grammy"

import {
  AlertSeverity,
  CleaningStatus,
  type Manager,
} from "@bnb-ops/db"

import { prisma } from "../airtable-sync.js"
import { acknowledgeAlert } from "../alerts/alert-service.js"
import { reassignCleaningsForAbsentCleaner } from "./assign-cleanings.js"

const MAX_ALERTS_PER_MSG = 15

const MAIN_MENU = new InlineKeyboard()
  .text("🚨 Alert attivi", "mgr:alerts")
  .row()
  .text("📊 Riepilogo oggi", "mgr:summary")
  .row()
  .text("🤒 Cleaner assente", "mgr:absent")
  .row()
  .text("ℹ️ Info", "mgr:info")

// === Sessione assenza in memoria ===
type AbsenceSession = {
  cleanerId: string
  cleanerName: string
  dateFrom: Date
  dateTo: Date
}

const pendingAbsence = new Map<string, AbsenceSession>()
const awaitingCustomRange = new Map<string, { cleanerId: string; cleanerName: string }>()

// === Helpers timezone Europe/Rome ===
function romeOffsetHours(year: number, month: number, day: number): number {
  // Sniff CET (+1) vs CEST (+2) per il giorno richiesto, usando un probe a mezzogiorno UTC.
  const probe = new Date(Date.UTC(year, month - 1, day, 12, 0, 0))
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Rome",
    timeZoneName: "short",
  }).formatToParts(probe)
  const tz = parts.find((p) => p.type === "timeZoneName")?.value ?? "CET"
  return tz === "CEST" ? 2 : 1
}

function romeStartOfDay(year: number, month: number, day: number): Date {
  const off = romeOffsetHours(year, month, day)
  return new Date(Date.UTC(year, month - 1, day, -off, 0, 0))
}

function romeEndOfDay(year: number, month: number, day: number): Date {
  const off = romeOffsetHours(year, month, day)
  // 23:59:59.999 in Rome → UTC
  return new Date(Date.UTC(year, month - 1, day, 23 - off, 59, 59, 999))
}

function todayInRome(): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date())
  return {
    year: +(parts.find((p) => p.type === "year")?.value ?? "1970"),
    month: +(parts.find((p) => p.type === "month")?.value ?? "01"),
    day: +(parts.find((p) => p.type === "day")?.value ?? "01"),
  }
}

function addRomeDays(
  base: { year: number; month: number; day: number },
  n: number,
): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(base.year, base.month - 1, base.day, 12, 0, 0))
  d.setUTCDate(d.getUTCDate() + n)
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  }
}

const ROME_DATE_FMT = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
})

function formatRomeDate(d: Date): string {
  return ROME_DATE_FMT.format(d)
}

/** Parsa "DD/MM/YYYY" o "DD/MM/YYYY-DD/MM/YYYY". Ritorna [from, to] o null. */
function parseDateRangeInput(input: string): { from: Date; to: Date } | null {
  const trimmed = input.trim()
  const parts = trimmed.split("-").map((p) => p.trim())
  if (parts.length < 1 || parts.length > 2) return null
  const fromParts = parts[0].split("/")
  if (fromParts.length !== 3) return null
  const [fd, fm, fyRaw] = fromParts.map((p) => parseInt(p, 10))
  if ([fd, fm, fyRaw].some((n) => Number.isNaN(n))) return null
  const fy = fyRaw < 100 ? 2000 + fyRaw : fyRaw

  let to: { d: number; m: number; y: number }
  if (parts.length === 2) {
    const toParts = parts[1].split("/")
    if (toParts.length !== 3) return null
    const [td, tm, tyRaw] = toParts.map((p) => parseInt(p, 10))
    if ([td, tm, tyRaw].some((n) => Number.isNaN(n))) return null
    to = { d: td, m: tm, y: tyRaw < 100 ? 2000 + tyRaw : tyRaw }
  } else {
    to = { d: fd, m: fm, y: fy }
  }

  const from = romeStartOfDay(fy, fm, fd)
  const toEnd = romeEndOfDay(to.y, to.m, to.d)
  if (from > toEnd) return null
  return { from, to: toEnd }
}

function escapeMd(text: string): string {
  return text.replace(/([_*\[\]()~`>#+=|{}.!\\-])/g, "\\$1")
}

function severityEmoji(s: AlertSeverity): string {
  if (s === AlertSeverity.ERROR) return "🚨"
  if (s === AlertSeverity.WARNING) return "⚠️"
  return "ℹ️"
}

function timeAgo(d: Date): string {
  const ms = Date.now() - d.getTime()
  const min = Math.floor(ms / 60_000)
  if (min < 1) return "ora"
  if (min < 60) return `${min} min fa`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h fa`
  const day = Math.floor(hr / 24)
  return `${day}g fa`
}

async function findManagerByChat(chatId: string): Promise<Manager | null> {
  return prisma.manager.findUnique({ where: { telegramChatId: chatId } })
}

async function sendMenu(ctx: Context, m: Manager) {
  await ctx.reply(`Ciao ${m.name}! Cosa vuoi fare?`, { reply_markup: MAIN_MENU })
}

async function sendActiveAlerts(ctx: Context) {
  const alerts = await prisma.alert.findMany({
    where: { acknowledged: false },
    orderBy: { createdAt: "desc" },
    take: MAX_ALERTS_PER_MSG,
  })
  if (alerts.length === 0) {
    await ctx.reply("🎉 Nessun alert attivo.")
    return
  }
  await ctx.reply(`Alert attivi (${alerts.length}):`)
  for (const a of alerts) {
    const text = [
      `${severityEmoji(a.severity)} *${escapeMd(a.title)}*`,
      "",
      escapeMd(a.message),
      "",
      `_${escapeMd(timeAgo(a.createdAt))}_`,
    ].join("\n")
    await ctx.reply(text, {
      parse_mode: "MarkdownV2",
      reply_markup: new InlineKeyboard().text("✓ Risolto", `ack:${a.id}`),
    })
  }
}

async function sendDailySummary(ctx: Context) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const dayAfter = new Date(tomorrow)
  dayAfter.setDate(dayAfter.getDate() + 1)

  const [
    completedToday,
    inProgressToday,
    scheduledToday,
    deliveriesTomorrow,
    alertsToday,
  ] = await Promise.all([
    prisma.cleaning.count({
      where: {
        completedAt: { gte: today, lt: tomorrow },
        status: CleaningStatus.COMPLETED,
      },
    }),
    prisma.cleaning.count({
      where: {
        scheduledFor: { gte: today, lt: tomorrow },
        status: CleaningStatus.IN_PROGRESS,
      },
    }),
    prisma.cleaning.count({
      where: {
        scheduledFor: { gte: today, lt: tomorrow },
        status: CleaningStatus.SCHEDULED,
      },
    }),
    prisma.delivery.count({
      where: {
        scheduledFor: { gte: tomorrow, lt: dayAfter },
        status: "SCHEDULED",
      },
    }),
    prisma.alert.count({
      where: { createdAt: { gte: today, lt: tomorrow } },
    }),
  ])

  const lines = [
    "📊 *Riepilogo oggi*",
    "",
    `🧹 Pulizie completate: ${completedToday}`,
    `▶️ Pulizie in corso: ${inProgressToday}`,
    `📅 Pulizie da fare: ${scheduledToday}`,
    "",
    `📦 Consegne di domani: ${deliveriesTomorrow}`,
    "",
    `🔔 Alert generati: ${alertsToday}`,
  ]
  await ctx.reply(lines.join("\n"), { parse_mode: "MarkdownV2" })
}

async function showAbsencePreview(
  ctx: Context,
  session: AbsenceSession,
): Promise<void> {
  const chatId = ctx.chat?.id.toString()
  if (!chatId) return

  const count = await prisma.cleaning.count({
    where: {
      cleanerId: session.cleanerId,
      status: CleaningStatus.SCHEDULED,
      scheduledFor: { gte: session.dateFrom, lte: session.dateTo },
    },
  })

  pendingAbsence.set(chatId, session)

  const lines = [
    "🤒 *Confermi assenza?*",
    `Cleaner: ${escapeMd(session.cleanerName)}`,
    `Periodo: ${escapeMd(formatRomeDate(session.dateFrom))} → ${escapeMd(formatRomeDate(session.dateTo))}`,
    "",
    count === 0
      ? "_Nessuna pulizia da riassegnare nel periodo\\._"
      : `Cleaning da riassegnare: ${count}`,
  ]
  const kb = new InlineKeyboard()
    .text("✅ Conferma", "ca:confirm")
    .text("❌ Annulla", "ca:cancel")
  await ctx.reply(lines.join("\n"), {
    parse_mode: "MarkdownV2",
    reply_markup: kb,
  })
}

export function createManagerBot(token: string): Bot {
  const bot = new Bot(token)

  bot.catch((err) => {
    const e = err.error
    if (e instanceof GrammyError) {
      console.error("[manager-bot] grammy error:", e.description)
    } else if (e instanceof HttpError) {
      console.error("[manager-bot] http error:", e.message)
    } else {
      console.error("[manager-bot] unknown error:", e)
    }
  })

  bot.command("start", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const existing = await findManagerByChat(chatId)
    if (existing) {
      await sendMenu(ctx, existing)
      return
    }
    await ctx.reply(
      "👋 Benvenuto nel bot Manager Mister Help.\nInserisci il tuo PIN a 6 cifre.",
    )
  })

  bot.command("menu", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const m = await findManagerByChat(chatId)
    if (!m) {
      await ctx.reply("Non sei connesso. Invia il tuo PIN.")
      return
    }
    await sendMenu(ctx, m)
  })

  bot.on("message:text", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const text = ctx.message.text.trim()
    const m = await findManagerByChat(chatId)

    if (m) {
      // Custom range pending?
      const pendingRange = awaitingCustomRange.get(chatId)
      if (pendingRange) {
        awaitingCustomRange.delete(chatId)
        const range = parseDateRangeInput(text)
        if (!range) {
          await ctx.reply(
            "Range non valido. Esempi: 06/06/2026 oppure 06/06/2026-10/06/2026",
          )
          return
        }
        await showAbsencePreview(ctx, {
          cleanerId: pendingRange.cleanerId,
          cleanerName: pendingRange.cleanerName,
          dateFrom: range.from,
          dateTo: range.to,
        })
        return
      }
      await sendMenu(ctx, m)
      return
    }

    if (!/^\d{6}$/.test(text)) {
      await ctx.reply("PIN non valido. Inserisci 6 cifre.")
      return
    }
    const manager = await prisma.manager.findUnique({ where: { pin: text } })
    if (!manager || !manager.active) {
      await ctx.reply("PIN non valido. Riprova.")
      return
    }
    if (manager.telegramChatId && manager.telegramChatId !== chatId) {
      await ctx.reply(
        "Questo PIN è già collegato a un altro account Telegram. Contatta l'amministratore.",
      )
      return
    }
    await prisma.manager.update({
      where: { id: manager.id },
      data: { telegramChatId: chatId },
    })
    await ctx.reply(`Ciao ${manager.name}\\! Sei connesso\\.`, {
      parse_mode: "MarkdownV2",
    })
    await sendMenu(ctx, manager)
  })

  // === Cleaner assente: step A → lista cleaner ===
  bot.callbackQuery("mgr:absent", async (ctx) => {
    await ctx.answerCallbackQuery()
    const chatId = ctx.chat?.id.toString()
    if (!chatId) return
    const m = await findManagerByChat(chatId)
    if (!m) {
      await ctx.reply("Non sei connesso.")
      return
    }
    const cleaners = await prisma.cleaner.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    })
    if (cleaners.length === 0) {
      await ctx.reply("Nessun cleaner attivo.")
      return
    }
    const kb = new InlineKeyboard()
    for (let i = 0; i < cleaners.length; i += 2) {
      const a = cleaners[i]
      const b = cleaners[i + 1]
      kb.text(a.name, `ca:select:${a.id}`)
      if (b) kb.text(b.name, `ca:select:${b.id}`)
      kb.row()
    }
    await ctx.reply("Quale cleaner è assente?", { reply_markup: kb })
  })

  // === Step B → selezione date ===
  bot.callbackQuery(/^ca:select:(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    const cleanerId = ctx.match[1]
    const cleaner = await prisma.cleaner.findUnique({
      where: { id: cleanerId },
      select: { id: true, name: true },
    })
    if (!cleaner) {
      await ctx.reply("Cleaner non trovato.")
      return
    }
    const kb = new InlineKeyboard()
      .text("🗓️ Solo oggi", `ca:date:today:${cleanerId}`)
      .row()
      .text("🗓️ Solo domani", `ca:date:tomorrow:${cleanerId}`)
      .row()
      .text("🗓️ Oggi + domani", `ca:date:2days:${cleanerId}`)
      .row()
      .text("🗓️ Questa settimana (oggi → dom)", `ca:date:week:${cleanerId}`)
      .row()
      .text("🗓️ Range custom", `ca:date:custom:${cleanerId}`)
    await ctx.reply(`Assenza di *${escapeMd(cleaner.name)}* — periodo?`, {
      parse_mode: "MarkdownV2",
      reply_markup: kb,
    })
  })

  // === Step B → date scelte (predefinite) ===
  bot.callbackQuery(/^ca:date:(today|tomorrow|2days|week|custom):(.+)$/, async (ctx) => {
    await ctx.answerCallbackQuery()
    const kind = ctx.match[1]
    const cleanerId = ctx.match[2]
    const cleaner = await prisma.cleaner.findUnique({
      where: { id: cleanerId },
      select: { id: true, name: true },
    })
    if (!cleaner) {
      await ctx.reply("Cleaner non trovato.")
      return
    }
    const chatId = ctx.chat?.id.toString()
    if (!chatId) return

    if (kind === "custom") {
      awaitingCustomRange.set(chatId, {
        cleanerId,
        cleanerName: cleaner.name,
      })
      await ctx.reply(
        "Scrivi il range. Esempi:\n• `06/06/2026`\n• `06/06/2026-10/06/2026`",
        { parse_mode: "MarkdownV2" },
      )
      return
    }

    const today = todayInRome()
    let from: Date
    let to: Date
    if (kind === "today") {
      from = romeStartOfDay(today.year, today.month, today.day)
      to = romeEndOfDay(today.year, today.month, today.day)
    } else if (kind === "tomorrow") {
      const t = addRomeDays(today, 1)
      from = romeStartOfDay(t.year, t.month, t.day)
      to = romeEndOfDay(t.year, t.month, t.day)
    } else if (kind === "2days") {
      const t = addRomeDays(today, 1)
      from = romeStartOfDay(today.year, today.month, today.day)
      to = romeEndOfDay(t.year, t.month, t.day)
    } else {
      // week → fino a domenica inclusa
      const todayDate = new Date(
        Date.UTC(today.year, today.month - 1, today.day, 12, 0, 0),
      )
      const dayOfWeek = (todayDate.getUTCDay() + 6) % 7 // 0=Mon..6=Sun
      const daysUntilSunday = 6 - dayOfWeek
      const sunday = addRomeDays(today, daysUntilSunday)
      from = romeStartOfDay(today.year, today.month, today.day)
      to = romeEndOfDay(sunday.year, sunday.month, sunday.day)
    }

    await showAbsencePreview(ctx, {
      cleanerId,
      cleanerName: cleaner.name,
      dateFrom: from,
      dateTo: to,
    })
  })

  // === Step D → conferma o annulla ===
  bot.callbackQuery("ca:confirm", async (ctx) => {
    await ctx.answerCallbackQuery()
    const chatId = ctx.chat?.id.toString()
    if (!chatId) return
    const manager = await findManagerByChat(chatId)
    if (!manager) {
      await ctx.reply("Non sei connesso.")
      return
    }
    const session = pendingAbsence.get(chatId)
    if (!session) {
      await ctx.reply("Sessione scaduta. Riparti da /menu.")
      return
    }
    pendingAbsence.delete(chatId)

    // Crea record assenza
    await prisma.cleanerAbsence.create({
      data: {
        cleanerId: session.cleanerId,
        dateFrom: session.dateFrom,
        dateTo: session.dateTo,
        createdByManagerId: manager.id,
      },
    })

    // Riassegna
    const report = await reassignCleaningsForAbsentCleaner({
      cleanerId: session.cleanerId,
      dateFrom: session.dateFrom,
      dateTo: session.dateTo,
    })

    try {
      await ctx.editMessageReplyMarkup(undefined)
    } catch {
      // ignore
    }

    const lines = [
      "✅ *Assenza registrata*",
      `Cleaner: ${escapeMd(session.cleanerName)}`,
      `Periodo: ${escapeMd(formatRomeDate(session.dateFrom))} → ${escapeMd(formatRomeDate(session.dateTo))}`,
      "",
      `Cleaning riassegnate: ${report.reassigned}/${report.unassigned}`,
      `Orfane \\(senza sostituto\\): ${report.orphan}`,
    ]
    if (report.orphan > 0) {
      lines.push("")
      lines.push("*Orfane:*")
      for (const d of report.details.filter((x) => x.newCleanerName == null)) {
        lines.push(
          `• ${escapeMd(d.apartmentName)} — ${escapeMd(formatRomeDate(d.scheduledFor))}`,
        )
      }
    }
    await ctx.reply(lines.join("\n"), {
      parse_mode: "MarkdownV2",
      reply_markup: MAIN_MENU,
    })
  })

  bot.callbackQuery("ca:cancel", async (ctx) => {
    await ctx.answerCallbackQuery({ text: "Annullato" })
    const chatId = ctx.chat?.id.toString()
    if (chatId) pendingAbsence.delete(chatId)
    try {
      await ctx.editMessageReplyMarkup(undefined)
    } catch {
      // ignore
    }
    await ctx.reply("Operazione annullata.", { reply_markup: MAIN_MENU })
  })

  bot.callbackQuery("mgr:alerts", async (ctx) => {
    await ctx.answerCallbackQuery()
    const chatId = ctx.chat?.id.toString()
    if (!chatId) return
    const m = await findManagerByChat(chatId)
    if (!m) {
      await ctx.reply("Non sei connesso.")
      return
    }
    await sendActiveAlerts(ctx)
  })

  bot.callbackQuery("mgr:summary", async (ctx) => {
    await ctx.answerCallbackQuery()
    const chatId = ctx.chat?.id.toString()
    if (!chatId) return
    const m = await findManagerByChat(chatId)
    if (!m) {
      await ctx.reply("Non sei connesso.")
      return
    }
    await sendDailySummary(ctx)
  })

  bot.callbackQuery("mgr:info", async (ctx) => {
    await ctx.answerCallbackQuery()
    await ctx.reply(
      "ℹ️ *Manager Mister Help*\n\nRicevi alert in tempo reale\\. Usa il menu per riepiloghi\\.\nPer cambiare account: /start",
      { parse_mode: "MarkdownV2" },
    )
  })

  bot.callbackQuery(/^ack:(.+)$/, async (ctx) => {
    const id = ctx.match[1]
    const chatId = ctx.chat?.id.toString()
    if (!chatId) {
      await ctx.answerCallbackQuery()
      return
    }
    const m = await findManagerByChat(chatId)
    if (!m) {
      await ctx.answerCallbackQuery({ text: "Non sei connesso" })
      return
    }
    const result = await acknowledgeAlert(id, m.name)
    if (!result) {
      await ctx.answerCallbackQuery({ text: "Alert non trovato" })
      return
    }
    await ctx.answerCallbackQuery({ text: "Risolto ✓" })
    try {
      await ctx.editMessageReplyMarkup(undefined)
    } catch {
      // ignore: messaggio troppo vecchio o già editato
    }
  })

  return bot
}
