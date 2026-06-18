import {
  Bot,
  type Context,
  GrammyError,
  HttpError,
  InlineKeyboard,
} from "grammy"

import { DeliveryStatus, type Courier } from "@bnb-ops/db"

import { prisma } from "../airtable-sync.js"

const MAIN_MENU = new InlineKeyboard()
  .text("📦 Consegne di oggi", "courier:today")
  .row()
  .text("ℹ️ Info", "courier:info")

const MAX_DELIVERIES_PER_MSG = 12

type PendingAction = {
  action: "skip" | "problem"
  deliveryId: string
}

const awaitingReason = new Map<string, PendingAction>()

function escapeMd(text: string): string {
  return text.replace(/([_*\[\]()~`>#+=|{}.!\\-])/g, "\\$1")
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

function romeMidnightUtc(y: number, m: number, d: number): Date {
  const guess = new Date(Date.UTC(y, m - 1, d, 0, 0, 0))
  const hourStr =
    ROME_HOUR_FMT.formatToParts(guess).find((p) => p.type === "hour")?.value ??
    "0"
  let hour = Number(hourStr)
  if (hour >= 24) hour -= 24
  return new Date(guess.getTime() - hour * 60 * 60 * 1000)
}

function todayRomeWindow(now: Date = new Date()): { start: Date; end: Date } {
  const [y, m, d] = ROME_DATE_FMT.format(now).split("-").map(Number)
  return {
    start: romeMidnightUtc(y, m, d),
    end: romeMidnightUtc(y, m, d + 1),
  }
}

async function findCourierByChat(chatId: string): Promise<Courier | null> {
  return prisma.courier.findUnique({ where: { telegramChatId: chatId } })
}

function deliveryKeyboard(deliveryId: string): InlineKeyboard {
  return new InlineKeyboard()
    .text("✅ Consegnato", `cou:done:${deliveryId}`)
    .row()
    .text("⏭️ Saltato", `cou:skip:${deliveryId}`)
    .text("⚠️ Problema", `cou:problem:${deliveryId}`)
}

async function todayCourierProgress(courierId: string): Promise<{
  total: number
  pending: number
  done: number
}> {
  const { start, end } = todayRomeWindow()
  const grouped = await prisma.delivery.groupBy({
    by: ["status"],
    where: {
      courierId,
      scheduledFor: { gte: start, lt: end },
    },
    _count: { _all: true },
  })
  let pending = 0
  let done = 0
  let total = 0
  for (const g of grouped) {
    const n = g._count._all
    total += n
    if (g.status === DeliveryStatus.DELIVERED) done += n
    else if (
      g.status === DeliveryStatus.SCHEDULED ||
      g.status === DeliveryStatus.PROBLEM
    ) {
      pending += n
    }
  }
  return { total, pending, done }
}

async function sendMainMenu(ctx: Context, c: Courier) {
  await ctx.reply(`Ciao ${c.name}! Cosa vuoi fare?`, { reply_markup: MAIN_MENU })
}

async function sendTodayDeliveries(ctx: Context, courierId: string) {
  const { start, end } = todayRomeWindow()
  const deliveries = await prisma.delivery.findMany({
    where: {
      courierId,
      scheduledFor: { gte: start, lt: end },
      status: { in: [DeliveryStatus.SCHEDULED, DeliveryStatus.PROBLEM] },
    },
    orderBy: [{ scheduledFor: "asc" }, { apartment: { name: "asc" } }],
    select: {
      id: true,
      status: true,
      scheduledFor: true,
      apartment: {
        select: {
          name: true,
          address: true,
          accessInfo: true,
          cleanLinenLocation: true,
          dirtyLinenLocation: true,
          zone: { select: { name: true } },
        },
      },
    },
  })

  const progress = await todayCourierProgress(courierId)

  if (deliveries.length === 0) {
    if (progress.done > 0 && progress.pending === 0) {
      await ctx.reply(
        `🎉 Tutte le consegne completate per oggi! Grazie.\n\nConsegne: ${progress.done}/${progress.total}`,
        { reply_markup: MAIN_MENU },
      )
    } else {
      await ctx.reply("✅ Nessuna consegna assegnata oggi.", {
        reply_markup: MAIN_MENU,
      })
    }
    return
  }

  await ctx.reply(
    `Consegne di oggi: ${deliveries.length} da fare\nCompletate: ${progress.done}/${progress.total}`,
  )
  for (const d of deliveries.slice(0, MAX_DELIVERIES_PER_MSG)) {
    const time = ROME_TIME_FMT.format(d.scheduledFor)
    const lines: string[] = [
      `🕐 *${escapeMd(time)}* \\- *${escapeMd(d.apartment.name)}*`,
      `📍 ${escapeMd(d.apartment.address)}`,
    ]
    if (d.apartment.zone) {
      lines.push(`🗺️ ${escapeMd(d.apartment.zone.name)}`)
    }
    const access = d.apartment.accessInfo?.trim()
    if (access) {
      lines.push("", "🔑 *ACCESSO:*", escapeMd(access))
    }
    const cleanLoc = d.apartment.cleanLinenLocation?.trim()
    if (cleanLoc) {
      lines.push("", "🧺 *PULITO:*", escapeMd(cleanLoc))
    }
    const dirtyLoc = d.apartment.dirtyLinenLocation?.trim()
    if (dirtyLoc) {
      lines.push("", "🧺 *SPORCO:*", escapeMd(dirtyLoc))
    }
    await ctx.reply(lines.join("\n"), {
      parse_mode: "MarkdownV2",
      reply_markup: deliveryKeyboard(d.id),
    })
  }
}

export function createCourierBot(token: string): Bot {
  const bot = new Bot(token)

  bot.catch((err) => {
    const e = err.error
    if (e instanceof GrammyError) {
      console.error("[courier-bot] grammy error:", e.description)
    } else if (e instanceof HttpError) {
      console.error("[courier-bot] http error:", e.message)
    } else {
      console.error("[courier-bot] unknown error:", e)
    }
  })

  bot.command("start", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const existing = await findCourierByChat(chatId)
    if (existing) {
      await sendMainMenu(ctx, existing)
      return
    }
    await ctx.reply(
      "👋 Benvenuto nel bot Fattorino Mister Help.\nInserisci il tuo PIN a 6 cifre.",
    )
  })

  bot.command("menu", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const c = await findCourierByChat(chatId)
    if (!c) {
      await ctx.reply("Non sei connesso. Invia il tuo PIN a 6 cifre.")
      return
    }
    await sendMainMenu(ctx, c)
  })

  bot.command("consegne", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const c = await findCourierByChat(chatId)
    if (!c) {
      await ctx.reply("Non sei connesso. Invia il tuo PIN a 6 cifre.")
      return
    }
    await sendTodayDeliveries(ctx, c.id)
  })

  // === Auth via PIN + reason capture ===
  bot.on("message:text", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const text = ctx.message.text.trim()
    const c = await findCourierByChat(chatId)

    if (c) {
      const pending = awaitingReason.get(chatId)
      if (pending) {
        awaitingReason.delete(chatId)
        const newStatus =
          pending.action === "skip"
            ? DeliveryStatus.SKIPPED
            : DeliveryStatus.PROBLEM
        await prisma.delivery.update({
          where: { id: pending.deliveryId },
          data: { status: newStatus, notes: text, courierId: c.id },
        })
        await ctx.reply(
          newStatus === DeliveryStatus.SKIPPED
            ? "Saltata. Annotato il motivo."
            : "Problema registrato. Grazie!",
          { reply_markup: MAIN_MENU },
        )
        return
      }
      await sendMainMenu(ctx, c)
      return
    }

    if (!/^\d{6}$/.test(text)) {
      await ctx.reply("PIN non valido. Inserisci 6 cifre.")
      return
    }
    const courier = await prisma.courier.findUnique({
      where: { pin: text },
    })
    if (!courier || !courier.active) {
      await ctx.reply("PIN non valido. Riprova.")
      return
    }
    if (courier.telegramChatId && courier.telegramChatId !== chatId) {
      await ctx.reply(
        "Questo PIN è già collegato a un altro account Telegram. Contatta l'amministratore.",
      )
      return
    }
    await prisma.courier.update({
      where: { id: courier.id },
      data: { telegramChatId: chatId },
    })
    await ctx.reply(`Ciao ${escapeMd(courier.name)}\\! Sei connesso\\.`, {
      parse_mode: "MarkdownV2",
    })
    await sendMainMenu(ctx, courier)
  })

  // === Menu callbacks ===
  bot.callbackQuery("courier:today", async (ctx) => {
    await ctx.answerCallbackQuery()
    const chatId = ctx.chat?.id.toString()
    if (!chatId) return
    const c = await findCourierByChat(chatId)
    if (!c) {
      await ctx.reply("Non sei connesso. Invia il tuo PIN.")
      return
    }
    await sendTodayDeliveries(ctx, c.id)
  })

  bot.callbackQuery("courier:info", async (ctx) => {
    await ctx.answerCallbackQuery()
    await ctx.reply(
      "ℹ️ *Fattorino Mister Help*\n\nUsa il menu per vedere le consegne assegnate\\.\nPer cambiare account: /start",
      { parse_mode: "MarkdownV2" },
    )
  })

  // === Delivery actions ===
  async function handleDone(ctx: Context, id: string): Promise<void> {
    const chatId = ctx.chat?.id.toString()
    if (!chatId) {
      await ctx.answerCallbackQuery()
      return
    }
    const c = await findCourierByChat(chatId)
    if (!c) {
      await ctx.answerCallbackQuery({ text: "Non sei connesso" })
      return
    }
    const delivery = await prisma.delivery.findUnique({
      where: { id },
      include: { apartment: { select: { name: true } } },
    })
    if (!delivery) {
      await ctx.answerCallbackQuery({ text: "Consegna non trovata" })
      return
    }
    // Status update by courier is metadata (non LinenStock), writes even in DEMO_MODE.
    await prisma.delivery.update({
      where: { id },
      data: {
        status: DeliveryStatus.DELIVERED,
        deliveredAt: new Date(),
        courierId: c.id,
      },
    })
    await ctx.answerCallbackQuery({ text: "Consegnato!" })
    try {
      await ctx.editMessageReplyMarkup(undefined)
    } catch {
      // ignore
    }
    await ctx.reply(`✅ ${delivery.apartment.name} consegnato`)

    const progress = await todayCourierProgress(c.id)
    if (progress.pending === 0 && progress.done > 0) {
      await ctx.reply(
        `🎉 Tutte le consegne completate per oggi! Grazie.\n\nConsegne: ${progress.done}/${progress.total}`,
        { reply_markup: MAIN_MENU },
      )
    } else if (progress.total > 0) {
      await ctx.reply(`Consegne: ${progress.done}/${progress.total}`)
    }
  }

  bot.callbackQuery(/^cou:done:(.+)$/, async (ctx) => {
    await handleDone(ctx, ctx.match[1])
  })

  bot.callbackQuery(/^cou:skip:(.+)$/, async (ctx) => {
    const id = ctx.match[1]
    const chatId = ctx.chat?.id.toString()
    if (!chatId) {
      await ctx.answerCallbackQuery()
      return
    }
    awaitingReason.set(chatId, { action: "skip", deliveryId: id })
    await ctx.answerCallbackQuery()
    await ctx.reply("⏭️ Saltata. Scrivi il motivo:")
  })

  bot.callbackQuery(/^cou:problem:(.+)$/, async (ctx) => {
    const id = ctx.match[1]
    const chatId = ctx.chat?.id.toString()
    if (!chatId) {
      await ctx.answerCallbackQuery()
      return
    }
    awaitingReason.set(chatId, { action: "problem", deliveryId: id })
    await ctx.answerCallbackQuery()
    await ctx.reply("⚠️ Problema. Descrivi cosa è successo:")
  })

  return bot
}
