import {
  Bot,
  type Context,
  GrammyError,
  HttpError,
  InlineKeyboard,
} from "grammy"

import {
  AlertSeverity,
  AlertType,
  DeliveryStatus,
  LinenType,
  type Warehouse,
} from "@bnb-ops/db"

import { prisma } from "../airtable-sync.js"
import { createAlert } from "../alerts/alert-service.js"
import { DEMO_MODE } from "../config.js"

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

const MAX_DELIVERIES_PER_MSG = 10

const MAIN_MENU = new InlineKeyboard()
  .text("📋 Le mie consegne", "wh:today")
  .row()
  .text("ℹ️ Info", "wh:info")

type PendingAction = {
  action: "skip" | "problem"
  deliveryId: string
}

const awaitingReason = new Map<string, PendingAction>()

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

async function findWarehouseByChat(chatId: string): Promise<Warehouse | null> {
  return prisma.warehouse.findUnique({ where: { telegramChatId: chatId } })
}

function deliveryKeyboard(deliveryId: string): InlineKeyboard {
  return new InlineKeyboard()
    .text("✅ Confermato", `delivery:confirm:${deliveryId}`)
    .row()
    .text("⏭️ Saltato", `dlv:skip:${deliveryId}`)
    .text("⚠️ Problema", `dlv:problem:${deliveryId}`)
}

async function todayDeliveryProgress(): Promise<{
  total: number
  pending: number
  confirmed: number
}> {
  const today = startOfDay(new Date())
  const tomorrow = addDays(today, 1)
  const grouped = await prisma.delivery.groupBy({
    by: ["status"],
    where: { scheduledFor: { gte: today, lt: tomorrow } },
    _count: { _all: true },
  })
  let pending = 0
  let confirmed = 0
  let total = 0
  for (const g of grouped) {
    const n = g._count._all
    total += n
    if (g.status === DeliveryStatus.DELIVERED) confirmed += n
    else if (g.status === DeliveryStatus.SCHEDULED) pending += n
  }
  return { total, pending, confirmed }
}

async function sendMainMenu(ctx: Context, w: Warehouse) {
  await ctx.reply(`Ciao ${w.name}! Cosa vuoi fare?`, { reply_markup: MAIN_MENU })
}

async function sendTodayDeliveries(ctx: Context, warehouseId: string) {
  const today = startOfDay(new Date())
  const tomorrow = addDays(today, 1)
  const deliveries = await prisma.delivery.findMany({
    where: {
      scheduledFor: { gte: today, lt: tomorrow },
      status: { in: [DeliveryStatus.SCHEDULED, DeliveryStatus.PROBLEM] },
    },
    orderBy: [
      { apartment: { zoneId: "asc" } },
      { apartment: { name: "asc" } },
    ],
    select: {
      id: true,
      status: true,
      apartment: {
        select: {
          name: true,
          address: true,
          zone: { select: { name: true } },
          kit: { select: { linenType: true, quantity: true } },
        },
      },
    },
  })

  const progress = await todayDeliveryProgress()

  if (deliveries.length === 0) {
    if (progress.confirmed > 0 && progress.pending === 0) {
      await ctx.reply(
        `🎉 Tutte le consegne completate per oggi! Grazie.\n\nConsegne completate: ${progress.confirmed}/${progress.total}`,
        { reply_markup: MAIN_MENU },
      )
    } else {
      await ctx.reply("✅ Non ci sono consegne pending oggi", {
        reply_markup: MAIN_MENU,
      })
    }
    return
  }

  await ctx.reply(
    `Consegne di oggi: ${deliveries.length} da fare\nConsegne completate: ${progress.confirmed}/${progress.total}`,
  )
  for (const d of deliveries.slice(0, MAX_DELIVERIES_PER_MSG)) {
    const kitLines = d.apartment.kit
      .filter((k) => k.quantity > 0)
      .sort((a, b) =>
        LINEN_LABELS[a.linenType].localeCompare(LINEN_LABELS[b.linenType]),
      )
      .map((k) => `  • ${escapeMd(LINEN_LABELS[k.linenType])}: ${k.quantity}`)
    const lines = [
      `🏠 *${escapeMd(d.apartment.name)}*`,
      `📍 ${escapeMd(d.apartment.address)}`,
      d.apartment.zone ? `🗺️ ${escapeMd(d.apartment.zone.name)}` : "",
      "",
      "📦 *Biancheria*:",
      kitLines.length > 0 ? kitLines.join("\n") : "  _kit vuoto_",
    ].filter(Boolean)
    await ctx.reply(lines.join("\n"), {
      parse_mode: "MarkdownV2",
      reply_markup: deliveryKeyboard(d.id),
    })
  }
  // warehouseId unused for now — could in futuro filtrare delivery.warehouseId
  void warehouseId
}

async function sendStock(ctx: Context) {
  const [stocks, distributedByType] = await Promise.all([
    prisma.warehouseStock.findMany({ orderBy: { linenType: "asc" } }),
    prisma.kitItem.groupBy({
      by: ["linenType"],
      _sum: { quantity: true },
    }),
  ])
  const dist = new Map<LinenType, number>()
  for (const r of distributedByType) dist.set(r.linenType, r._sum.quantity ?? 0)

  if (stocks.length === 0) {
    await ctx.reply(
      "Inventario non configurato\\. Crea la tabella su Airtable e setta `AIRTABLE_TABLE_INVENTARIO`\\.",
      { parse_mode: "MarkdownV2" },
    )
    return
  }

  const lines = ["📦 *Stock magazzino*", ""]
  for (const s of stocks) {
    const distributed = dist.get(s.linenType) ?? 0
    const residual = s.total - distributed
    const low = residual < s.minThreshold ? "🔴" : "🟢"
    lines.push(
      `${low} ${escapeMd(LINEN_LABELS[s.linenType])}: ${residual}/${s.total} \\(soglia ${s.minThreshold}\\)`,
    )
  }
  await ctx.reply(lines.join("\n"), { parse_mode: "MarkdownV2" })
}

export function createMagazzinoBot(token: string): Bot {
  const bot = new Bot(token)

  bot.catch((err) => {
    const e = err.error
    if (e instanceof GrammyError) {
      console.error("[magazzino-bot] grammy error:", e.description)
    } else if (e instanceof HttpError) {
      console.error("[magazzino-bot] http error:", e.message)
    } else {
      console.error("[magazzino-bot] unknown error:", e)
    }
  })

  bot.command("start", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const existing = await findWarehouseByChat(chatId)
    if (existing) {
      await sendMainMenu(ctx, existing)
      return
    }
    await ctx.reply(
      "👋 Benvenuto nel bot Magazziniere Mister Help.\nInserisci il tuo PIN a 6 cifre.",
    )
  })

  bot.command("menu", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const w = await findWarehouseByChat(chatId)
    if (!w) {
      await ctx.reply("Non sei connesso. Invia il tuo PIN a 6 cifre.")
      return
    }
    await sendMainMenu(ctx, w)
  })

  bot.command("consegne", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const w = await findWarehouseByChat(chatId)
    if (!w) {
      await ctx.reply("Non sei connesso. Invia il tuo PIN a 6 cifre.")
      return
    }
    await sendTodayDeliveries(ctx, w.id)
  })

  // === Auth via PIN + reason capture ===
  bot.on("message:text", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const text = ctx.message.text.trim()
    const w = await findWarehouseByChat(chatId)

    // Già autenticato — controlla se stiamo aspettando un motivo
    if (w) {
      const pending = awaitingReason.get(chatId)
      if (pending) {
        awaitingReason.delete(chatId)
        const newStatus =
          pending.action === "skip"
            ? DeliveryStatus.SKIPPED
            : DeliveryStatus.PROBLEM
        const updated = await prisma.delivery.update({
          where: { id: pending.deliveryId },
          data: { status: newStatus, notes: text, warehouseId: w.id },
          include: {
            apartment: { select: { id: true, name: true } },
          },
        })
        await ctx.reply(
          newStatus === DeliveryStatus.SKIPPED
            ? "Saltata. Annotato il motivo."
            : "Problema registrato. Grazie!",
          { reply_markup: MAIN_MENU },
        )
        const isSkip = newStatus === DeliveryStatus.SKIPPED
        void createAlert({
          type: isSkip ? AlertType.DELIVERY_SKIPPED : AlertType.DELIVERY_PROBLEM,
          severity: isSkip ? AlertSeverity.WARNING : AlertSeverity.ERROR,
          title: isSkip
            ? `Consegna saltata: ${updated.apartment.name}`
            : `Problema consegna: ${updated.apartment.name}`,
          message: `Magazziniere ${w.name} ha segnalato: ${text}`,
          contextJson: {
            deliveryId: updated.id,
            apartmentId: updated.apartment.id,
            warehouseId: w.id,
            reason: text,
          },
          dedupKey: `delivery:${updated.id}`,
        }).catch((err) => {
          const msg = err instanceof Error ? err.message : String(err)
          console.warn(`[magazzino-bot] alert creation failed: ${msg}`)
        })
        return
      }
      // Non aspetta motivo, mostra menu
      await sendMainMenu(ctx, w)
      return
    }

    // Non autenticato — prova PIN
    if (!/^\d{6}$/.test(text)) {
      await ctx.reply("PIN non valido. Inserisci 6 cifre.")
      return
    }
    const warehouse = await prisma.warehouse.findUnique({
      where: { pin: text },
    })
    if (!warehouse || !warehouse.active) {
      await ctx.reply("PIN non valido. Riprova.")
      return
    }
    if (warehouse.telegramChatId && warehouse.telegramChatId !== chatId) {
      await ctx.reply(
        "Questo PIN è già collegato a un altro account Telegram. Contatta l'amministratore.",
      )
      return
    }
    await prisma.warehouse.update({
      where: { id: warehouse.id },
      data: { telegramChatId: chatId },
    })
    await ctx.reply(`Ciao ${warehouse.name}\\! Sei connesso\\.`, {
      parse_mode: "MarkdownV2",
    })
    await sendMainMenu(ctx, warehouse)
  })

  // === Menu callbacks ===
  bot.callbackQuery("wh:today", async (ctx) => {
    await ctx.answerCallbackQuery()
    const chatId = ctx.chat?.id.toString()
    if (!chatId) return
    const w = await findWarehouseByChat(chatId)
    if (!w) {
      await ctx.reply("Non sei connesso. Invia il tuo PIN.")
      return
    }
    await sendTodayDeliveries(ctx, w.id)
  })

  bot.callbackQuery("wh:stock", async (ctx) => {
    await ctx.answerCallbackQuery()
    const chatId = ctx.chat?.id.toString()
    if (!chatId) return
    const w = await findWarehouseByChat(chatId)
    if (!w) {
      await ctx.reply("Non sei connesso. Invia il tuo PIN.")
      return
    }
    await sendStock(ctx)
  })

  bot.callbackQuery("wh:info", async (ctx) => {
    await ctx.answerCallbackQuery()
    await ctx.reply(
      "ℹ️ *Magazziniere Mister Help*\n\nUsa il menu per vedere le consegne assegnate\\.\nPer cambiare account: /start",
      { parse_mode: "MarkdownV2" },
    )
  })

  // === Delivery actions ===
  async function handleConfirmDelivery(
    ctx: Context,
    id: string,
  ): Promise<void> {
    const chatId = ctx.chat?.id.toString()
    if (!chatId) {
      await ctx.answerCallbackQuery()
      return
    }
    const w = await findWarehouseByChat(chatId)
    if (!w) {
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
    if (!DEMO_MODE) {
      await prisma.delivery.update({
        where: { id },
        data: {
          status: DeliveryStatus.DELIVERED,
          deliveredAt: new Date(),
          warehouseId: w.id,
        },
      })
    }
    await ctx.answerCallbackQuery({
      text: DEMO_MODE ? "Demo" : "Confermato!",
    })
    try {
      await ctx.editMessageReplyMarkup(undefined)
    } catch {
      // ignore
    }
    const prefix = DEMO_MODE ? "🧪 (demo) " : ""
    await ctx.reply(`${prefix}✅ ${delivery.apartment.name} confermato`)

    const progress = await todayDeliveryProgress()
    if (progress.pending === 0 && progress.confirmed > 0) {
      await ctx.reply(
        `🎉 Tutte le consegne completate per oggi! Grazie.\n\nConsegne completate: ${progress.confirmed}/${progress.total}`,
        { reply_markup: MAIN_MENU },
      )
    } else if (progress.total > 0) {
      await ctx.reply(
        `Consegne completate: ${progress.confirmed}/${progress.total}`,
      )
    }
  }

  bot.callbackQuery(/^delivery:confirm:(.+)$/, async (ctx) => {
    await handleConfirmDelivery(ctx, ctx.match[1])
  })

  bot.callbackQuery(/^dlv:done:(.+)$/, async (ctx) => {
    await handleConfirmDelivery(ctx, ctx.match[1])
  })

  bot.callbackQuery(/^dlv:skip:(.+)$/, async (ctx) => {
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

  bot.callbackQuery(/^dlv:problem:(.+)$/, async (ctx) => {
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
