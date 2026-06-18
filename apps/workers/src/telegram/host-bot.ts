import {
  Bot,
  type Context,
  GrammyError,
  HttpError,
  InlineKeyboard,
} from "grammy"

import { CleaningStatus, type Host } from "@bnb-ops/db"

import { prisma } from "../airtable-sync.js"

const MAIN_MENU = new InlineKeyboard()
  .text("🧹 Pulizie recenti", "host:recent")
  .row()
  .text("ℹ️ Info", "host:info")

const MAX_RECENT = 10

function escapeMd(text: string): string {
  return text.replace(/([_*\[\]()~`>#+=|{}.!\\-])/g, "\\$1")
}

const ROME_DATE_FMT = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
})

function formatRomeDate(d: Date): string {
  return ROME_DATE_FMT.format(d)
}

async function findHostByChat(chatId: string): Promise<Host | null> {
  return prisma.host.findUnique({ where: { telegramChatId: chatId } })
}

async function sendMenu(ctx: Context, host: Pick<Host, "name">) {
  await ctx.reply(`Ciao ${host.name}! Cosa vuoi fare?`, {
    reply_markup: MAIN_MENU,
  })
}

function statusLabel(status: CleaningStatus): string {
  if (status === CleaningStatus.SCHEDULED) return "Programmata"
  if (status === CleaningStatus.IN_PROGRESS) return "In corso"
  if (status === CleaningStatus.COMPLETED) return "Completata"
  return "Saltata"
}

async function sendRecentCleanings(ctx: Context, host: Host) {
  const list = await prisma.cleaning.findMany({
    where: { apartment: { hostId: host.id } },
    orderBy: { scheduledFor: "desc" },
    take: MAX_RECENT,
    include: {
      apartment: { select: { name: true } },
      cleaner: { select: { name: true } },
    },
  })
  if (list.length === 0) {
    await ctx.reply("Nessuna pulizia recente per i tuoi appartamenti.")
    return
  }

  const lines = [
    `*Ultime ${escapeMd(String(list.length))} pulizie:*`,
    "",
  ]
  for (const c of list) {
    const when = c.completedAt ?? c.scheduledFor
    const status = statusLabel(c.status)
    const cleanerName = c.cleaner?.name ?? "non assegnato"
    lines.push(
      `• ${escapeMd(formatRomeDate(when))} \\- *${escapeMd(c.apartment.name)}*`,
    )
    lines.push(
      `  ${escapeMd(status)} \\| ${escapeMd(cleanerName)}`,
    )
  }
  await ctx.reply(lines.join("\n"), { parse_mode: "MarkdownV2" })
}

export function createHostBot(token: string): Bot {
  const bot = new Bot(token)

  bot.catch((err) => {
    const e = err.error
    if (e instanceof GrammyError) {
      console.error("[host-bot] grammy error:", e.description)
    } else if (e instanceof HttpError) {
      console.error("[host-bot] http error:", e.message)
    } else {
      console.error("[host-bot] unknown error:", e)
    }
  })

  bot.command("start", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const existing = await findHostByChat(chatId)
    if (existing) {
      await sendMenu(ctx, existing)
      return
    }
    await ctx.reply(
      "👋 Benvenuto nel bot Host Mister Help.\nInserisci il tuo PIN a 6 cifre.",
    )
  })

  bot.command("menu", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const host = await findHostByChat(chatId)
    if (!host) {
      await ctx.reply("Non sei connesso. Invia il tuo PIN.")
      return
    }
    await sendMenu(ctx, host)
  })

  bot.command("pulizie", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const host = await findHostByChat(chatId)
    if (!host) {
      await ctx.reply("Non sei connesso. Invia il tuo PIN.")
      return
    }
    await sendRecentCleanings(ctx, host)
  })

  bot.on("message:text", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const text = ctx.message.text.trim()
    const existing = await findHostByChat(chatId)

    if (existing) {
      await sendMenu(ctx, existing)
      return
    }

    if (!/^\d{6}$/.test(text)) {
      await ctx.reply("PIN non valido. Inserisci 6 cifre.")
      return
    }

    const host = await prisma.host.findUnique({ where: { pin: text } })
    if (!host) {
      await ctx.reply("PIN non valido. Riprova.")
      return
    }
    if (host.telegramChatId && host.telegramChatId !== chatId) {
      await ctx.reply(
        "Questo PIN è già collegato a un altro account Telegram. Contatta l'amministratore.",
      )
      return
    }

    await prisma.host.update({
      where: { id: host.id },
      data: { telegramChatId: chatId },
    })

    await ctx.reply(`Ciao ${escapeMd(host.name)}\\! Sei connesso\\.`, {
      parse_mode: "MarkdownV2",
    })
    await sendMenu(ctx, host)
  })

  bot.callbackQuery("host:recent", async (ctx) => {
    const chatId = ctx.chat?.id.toString()
    if (!chatId) {
      await ctx.answerCallbackQuery()
      return
    }
    const host = await findHostByChat(chatId)
    if (!host) {
      await ctx.answerCallbackQuery({ text: "Non sei connesso" })
      return
    }
    await ctx.answerCallbackQuery()
    await sendRecentCleanings(ctx, host)
  })

  bot.callbackQuery("host:info", async (ctx) => {
    await ctx.answerCallbackQuery()
    const lines = [
      "*Bot Host Mister Help*",
      "",
      "Riceverai automaticamente le foto delle pulizie completate dei tuoi appartamenti\\.",
      "",
      "Comandi disponibili:",
      "• /menu \\- mostra il menu principale",
      "• /pulizie \\- ultime pulizie",
    ]
    await ctx.reply(lines.join("\n"), { parse_mode: "MarkdownV2" })
  })

  return bot
}
