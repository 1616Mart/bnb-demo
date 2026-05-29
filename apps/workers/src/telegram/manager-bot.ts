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

const MAX_ALERTS_PER_MSG = 15

const MAIN_MENU = new InlineKeyboard()
  .text("🚨 Alert attivi", "mgr:alerts")
  .row()
  .text("📊 Riepilogo oggi", "mgr:summary")
  .row()
  .text("ℹ️ Info", "mgr:info")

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
