import { Bot, type Context, GrammyError, HttpError, InlineKeyboard } from "grammy"

import { AlertSeverity, AlertType, CleaningStatus, LinenType, Prisma, type Cleaner } from "@bnb-ops/db"

import { prisma } from "../airtable-sync.js"
import { createAlert } from "../alerts/alert-service.js"
import { DEMO_MODE } from "../config.js"
import {
  isSupabaseConfigured,
  uploadCleaningPhoto,
} from "../lib/supabase-storage.js"
import { sendCleaningPhotosToHost } from "./host-notifier.js"

const DEMO_BANNER_LINE = "🧪 *DEMO\\_MODE attivo \\- nessun dato salvato*"

const LINEN_SHORT: Record<LinenType, string> = {
  LENZUOLO_MATRIMONIALE: "Lenz mat",
  LENZUOLO_FRANCESE: "Lenz fra",
  LENZUOLO_SINGOLO: "Lenz sin",
  FEDERA: "Federa",
  COPRIPIUMINO_MATRIMONIALE: "Cop mat",
  COPRIPIUMINO_SINGOLO: "Cop sin",
  ASCIUGAMANO_DOCCIA: "Asc doccia",
  ASCIUGAMANO_VISO: "Asc viso",
  ASCIUGAMANO_VISO_PICCOLO: "Asc viso p.",
  ASCIUGAMANO_BIDET: "Asc bidet",
  SCENDIBAGNO: "Scendib.",
  TORCIONE_CUCINA: "Torcione",
  CARTA_IGIENICA: "Carta ig.",
}

const LINEN_LABEL_FULL: Record<LinenType, string> = {
  LENZUOLO_MATRIMONIALE: "Lenzuolo matrimoniale",
  LENZUOLO_FRANCESE: "Lenzuolo francese",
  LENZUOLO_SINGOLO: "Lenzuolo singolo",
  FEDERA: "Federa",
  COPRIPIUMINO_MATRIMONIALE: "Copripiumino matrimoniale",
  COPRIPIUMINO_SINGOLO: "Copripiumino singolo",
  ASCIUGAMANO_DOCCIA: "Asciugamano doccia",
  ASCIUGAMANO_VISO: "Asciugamano viso",
  ASCIUGAMANO_VISO_PICCOLO: "Asciugamano viso piccolo",
  ASCIUGAMANO_BIDET: "Asciugamano bidet",
  SCENDIBAGNO: "Scendibagno",
  TORCIONE_CUCINA: "Torcione cucina",
  CARTA_IGIENICA: "Carta igienica",
}

type LinenSessionItem = {
  /** Enum type for standard kit voci, or null for custom voci. */
  linenType: LinenType | null
  /** Stable identity used in callback data + lookups (enum value or `c:<id>`). */
  key: string
  shortLabel: string
  fullLabel: string
  standard: number
  qtyIn: number
  qtyOut: number
}

function kitSessionItem(linenType: LinenType, standard: number): LinenSessionItem {
  return {
    linenType,
    key: linenType,
    shortLabel: LINEN_SHORT[linenType],
    fullLabel: LINEN_LABEL_FULL[linenType],
    standard,
    qtyIn: 0,
    qtyOut: 0,
  }
}

function customSessionItem(
  id: string,
  name: string,
  quantity: number,
): LinenSessionItem {
  return {
    linenType: null,
    key: `c:${id}`,
    shortLabel: name,
    fullLabel: name,
    standard: quantity,
    qtyIn: 0,
    qtyOut: 0,
  }
}

type LinenSessionMode = "complete" | "edit"

type LinenPhase = "clean" | "dirty"

type OriginalMovement = {
  linenType: LinenType
  qtyIn: number
  qtyOut: number
}

type LinenSession = {
  cleaningId: string
  apartmentId: string
  apartmentName: string
  cleanerId: string
  cleanerName: string
  items: LinenSessionItem[]
  messageId?: number
  chatId: string
  mode: LinenSessionMode
  originalMovements?: OriginalMovement[]
  currentPhase: LinenPhase
}

const linenSessions = new Map<string, LinenSession>()

type PendingReport = {
  cleaningId: string
  apartmentId: string
  apartmentName: string
  cleanerId: string
  cleanerName: string
}

const awaitingReportFor = new Map<string, PendingReport>()

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000

function within24h(completedAt: Date | null): boolean {
  if (DEMO_MODE) return true
  if (!completedAt) return false
  return Date.now() - completedAt.getTime() < TWENTY_FOUR_HOURS_MS
}

function pluralizePulito(n: number): string {
  return n === 1 ? "pulito" : "puliti"
}

function pluralizeSporco(n: number): string {
  return n === 1 ? "sporco" : "sporchi"
}

const MAX_MESSAGE_CLEANINGS = 8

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

const DATE_LABEL = new Intl.DateTimeFormat("it-IT", {
  weekday: "short",
  day: "2-digit",
  month: "short",
})

function formatDateLabel(d: Date): string {
  return DATE_LABEL.format(d)
}

/**
 * Mappa in memoria: chatId → cleaningId in attesa di foto.
 * Volutamente non persistito — se il worker riparte, si perde lo stato di upload.
 */
const awaitingPhotoFor = new Map<string, string>()

const MAIN_MENU = new InlineKeyboard()
  .text("📋 Le mie pulizie oggi", "today")
  .row()
  .text("📅 Prossime pulizie", "upcoming")
  .row()
  .text("ℹ️ Info", "info")

async function findCleanerByChat(chatId: string): Promise<Cleaner | null> {
  return prisma.cleaner.findUnique({ where: { telegramChatId: chatId } })
}

function cleaningKeyboard(
  cleaningId: string,
  status: CleaningStatus,
  completedAt: Date | null,
): InlineKeyboard {
  const kb = new InlineKeyboard()
  if (status === CleaningStatus.SCHEDULED) {
    kb.text("▶️ Inizia", `start:${cleaningId}`).row()
  } else if (status === CleaningStatus.IN_PROGRESS) {
    kb.text("✅ Completa", `complete:${cleaningId}`).row()
  } else if (status === CleaningStatus.COMPLETED) {
    if (within24h(completedAt)) {
      kb.text("✏️ Modifica biancheria", `cln:edit:${cleaningId}`).row()
    }
  }
  kb.text("⚠️ Segnala problema", `cln:report:${cleaningId}`)
  return kb
}

async function sendMainMenu(ctx: Context, cleaner: Cleaner) {
  await ctx.reply(`Ciao ${cleaner.name}! Cosa vuoi fare?`, {
    reply_markup: MAIN_MENU,
  })
}

type CleaningWithApt = Awaited<ReturnType<typeof loadCleanings>>[number]

async function loadCleanings(
  cleanerId: string,
  fromDay: Date,
  toDay: Date,
) {
  return prisma.cleaning.findMany({
    where: {
      cleanerId,
      scheduledFor: { gte: fromDay, lt: toDay },
      status: { in: ["SCHEDULED", "IN_PROGRESS", "COMPLETED"] },
    },
    include: {
      apartment: { select: { name: true, address: true } },
    },
    orderBy: { scheduledFor: "asc" },
  })
}

function statusLabel(status: CleaningStatus): string {
  if (status === CleaningStatus.SCHEDULED) return "Programmata"
  if (status === CleaningStatus.IN_PROGRESS) return "In corso"
  if (status === CleaningStatus.COMPLETED) return "Completata"
  return "Saltata"
}

async function sendCleaningCard(ctx: Context, cleaning: CleaningWithApt) {
  const lines = [
    `🏠 *${escapeMd(cleaning.apartment.name)}*`,
    `📍 ${escapeMd(cleaning.apartment.address)}`,
    `📆 ${formatDateLabel(cleaning.scheduledFor)}`,
    `⏱️ Stato: ${statusLabel(cleaning.status)}`,
  ]
  if (cleaning.notes) {
    lines.push(`📝 ${escapeMd(cleaning.notes)}`)
  }
  await ctx.reply(lines.join("\n"), {
    reply_markup: cleaningKeyboard(
      cleaning.id,
      cleaning.status,
      cleaning.completedAt,
    ),
    parse_mode: "MarkdownV2",
  })
}

function escapeMd(text: string): string {
  // MarkdownV2 escape (caratteri speciali)
  return text.replace(/([_*\[\]()~`>#+=|{}.!\\-])/g, "\\$1")
}

export type TomorrowCleaningInput = {
  scheduledFor: Date
  apartment: { name: string; address: string }
}

const TOMORROW_TIME_FMT = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
})

const TOMORROW_DATE_FMT = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  weekday: "long",
  day: "numeric",
  month: "long",
})

/**
 * Invia a un cleaner il riepilogo delle pulizie di DOMANI con orari assegnati
 * dal manager via dashboard. Le cleaning vanno passate pre-caricate (la
 * dashboard ha già la query).
 */
export async function sendTomorrowSchedule(
  bot: Bot,
  cleaner: Pick<Cleaner, "id" | "name" | "telegramChatId">,
  cleanings: TomorrowCleaningInput[],
): Promise<{ sent: number; error?: string }> {
  if (!cleaner.telegramChatId) return { sent: 0, error: "no telegram" }
  if (cleanings.length === 0) return { sent: 0 }
  const sorted = [...cleanings].sort(
    (a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime(),
  )
  const dateLabel = TOMORROW_DATE_FMT.format(sorted[0].scheduledFor)
  const lines = [
    `🧹 Buongiorno ${escapeMd(cleaner.name)}\\!`,
    "",
    `Ecco le tue pulizie di DOMANI \\(${escapeMd(dateLabel)}\\):`,
    "",
  ]
  for (const c of sorted) {
    const time = TOMORROW_TIME_FMT.format(c.scheduledFor)
    lines.push(
      `• ${escapeMd(time)} \\- ${escapeMd(c.apartment.address)} \\(${escapeMd(c.apartment.name)}\\)`,
    )
  }
  lines.push("", "Buon lavoro\\! 💪")
  try {
    await bot.api.sendMessage(cleaner.telegramChatId, lines.join("\n"), {
      parse_mode: "MarkdownV2",
    })
    return { sent: cleanings.length }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { sent: 0, error: msg }
  }
}

/**
 * Invia a un cleaner la lista delle pulizie di oggi.
 * Esportata per essere chiamata dalla notifica mattutina.
 */
export async function sendTodayCleaningsForCleaner(
  bot: Bot,
  cleaner: Pick<Cleaner, "id" | "name" | "telegramChatId">,
): Promise<{ sent: number; error?: string }> {
  if (!cleaner.telegramChatId) return { sent: 0, error: "no telegram" }
  const today = startOfDay(new Date())
  const tomorrow = addDays(today, 1)
  const list = await loadCleanings(cleaner.id, today, tomorrow)
  if (list.length === 0) return { sent: 0 }

  const chatId = cleaner.telegramChatId
  try {
    const summaryLines = [
      `🌅 Buongiorno *${escapeMd(cleaner.name)}*\\!`,
      "",
      `Hai ${list.length} puliz${list.length === 1 ? "ia" : "ie"} in programma oggi:`,
      "",
    ]
    list.forEach((c, idx) => {
      summaryLines.push(`${idx + 1}\\. ${escapeMd(c.apartment.address)}`)
    })
    await bot.api.sendMessage(chatId, summaryLines.join("\n"), {
      parse_mode: "MarkdownV2",
    })
    for (const cleaning of list.slice(0, MAX_MESSAGE_CLEANINGS)) {
      const lines = [
        `🏠 *${escapeMd(cleaning.apartment.name)}*`,
        `📍 ${escapeMd(cleaning.apartment.address)}`,
      ]
      if (cleaning.notes) lines.push(`📝 ${escapeMd(cleaning.notes)}`)
      await bot.api.sendMessage(chatId, lines.join("\n"), {
        reply_markup: cleaningKeyboard(
          cleaning.id,
          cleaning.status,
          cleaning.completedAt,
        ),
        parse_mode: "MarkdownV2",
      })
    }
    return { sent: list.length }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { sent: 0, error: msg }
  }
}

export function createCleanerBot(token: string): Bot {
  const bot = new Bot(token)

  bot.catch((err) => {
    const e = err.error
    if (e instanceof GrammyError) {
      console.error("[bot] grammy error:", e.description)
    } else if (e instanceof HttpError) {
      console.error("[bot] http error:", e.message)
    } else {
      console.error("[bot] unknown error:", e)
    }
  })

  bot.command("start", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const existing = await findCleanerByChat(chatId)
    if (existing) {
      await sendMainMenu(ctx, existing)
      return
    }
    await ctx.reply(
      "👋 Benvenuto nel bot Mister Help Cleaner.\nInserisci il tuo PIN a 6 cifre.",
    )
  })

  bot.command("menu", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const cleaner = await findCleanerByChat(chatId)
    if (!cleaner) {
      await ctx.reply("Non sei ancora connesso. Invia il tuo PIN a 6 cifre.")
      return
    }
    await sendMainMenu(ctx, cleaner)
  })

  // === Auth via PIN per chat non ancora collegati ===
  bot.on("message:text", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const text = ctx.message.text.trim()

    // Intercetta segnalazione problema in corso (prima di tutto il resto)
    const pendingReport = awaitingReportFor.get(chatId)
    if (pendingReport) {
      awaitingReportFor.delete(chatId)
      if (!DEMO_MODE) {
        try {
          await createAlert({
            type: AlertType.MAINTENANCE_REPORT,
            severity: AlertSeverity.WARNING,
            title: `Problema ${pendingReport.apartmentName}`,
            message: `${pendingReport.cleanerName}: ${text}`,
            contextJson: {
              cleaningId: pendingReport.cleaningId,
              apartmentId: pendingReport.apartmentId,
              cleanerId: pendingReport.cleanerId,
              cleanerName: pendingReport.cleanerName,
              reportText: text,
            },
          })
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          console.error("[cleaner-bot] maintenance report alert failed:", msg)
          await ctx.reply(
            "⚠️ Errore nell'invio della segnalazione. Riprova fra poco.",
          )
          return
        }
      }
      if (DEMO_MODE) {
        await ctx.reply(
          `${DEMO_BANNER_LINE}\n\n✅ Segnalazione registrata \\(non inviata\\)\\.`,
          { parse_mode: "MarkdownV2", reply_markup: MAIN_MENU },
        )
      } else {
        await ctx.reply(
          "✅ Segnalazione inviata ai responsabili. Grazie!",
          { reply_markup: MAIN_MENU },
        )
      }
      return
    }

    const existing = await findCleanerByChat(chatId)
    if (existing) {
      // Già autenticato — ignora il testo libero, mostra il menu
      await sendMainMenu(ctx, existing)
      return
    }

    if (!/^\d{6}$/.test(text)) {
      await ctx.reply("PIN non valido. Inserisci 6 cifre.")
      return
    }

    const cleaner = await prisma.cleaner.findUnique({ where: { pin: text } })
    if (!cleaner || !cleaner.active) {
      await ctx.reply("PIN non valido. Riprova.")
      return
    }
    if (cleaner.telegramChatId && cleaner.telegramChatId !== chatId) {
      await ctx.reply(
        "Questo PIN è già collegato a un altro account Telegram. Contatta l'amministratore.",
      )
      return
    }
    await prisma.cleaner.update({
      where: { id: cleaner.id },
      data: { telegramChatId: chatId },
    })
    await ctx.reply(`Ciao ${cleaner.name}\\! Sei connesso\\.`, {
      parse_mode: "MarkdownV2",
    })
    await sendMainMenu(ctx, cleaner)
  })

  // === Menu callbacks ===
  bot.callbackQuery("today", async (ctx) => {
    await ctx.answerCallbackQuery()
    const chatId = ctx.chat?.id.toString()
    if (!chatId) return
    const cleaner = await findCleanerByChat(chatId)
    if (!cleaner) {
      await ctx.reply("Non sei connesso. Invia il tuo PIN.")
      return
    }
    const today = startOfDay(new Date())
    const tomorrow = addDays(today, 1)
    const list = await loadCleanings(cleaner.id, today, tomorrow)
    if (list.length === 0) {
      await ctx.reply("Nessuna pulizia per oggi 🎉")
      return
    }
    await ctx.reply(`Pulizie di oggi (${list.length}):`)
    for (const c of list.slice(0, MAX_MESSAGE_CLEANINGS)) {
      await sendCleaningCard(ctx, c)
    }
  })

  bot.callbackQuery("upcoming", async (ctx) => {
    await ctx.answerCallbackQuery()
    const chatId = ctx.chat?.id.toString()
    if (!chatId) return
    const cleaner = await findCleanerByChat(chatId)
    if (!cleaner) {
      await ctx.reply("Non sei connesso. Invia il tuo PIN.")
      return
    }
    const tomorrow = startOfDay(addDays(new Date(), 1))
    const horizon = addDays(tomorrow, 7)
    const list = await loadCleanings(cleaner.id, tomorrow, horizon)
    if (list.length === 0) {
      await ctx.reply("Nessuna pulizia nei prossimi 7 giorni.")
      return
    }
    await ctx.reply(`Prossime pulizie (${list.length}):`)
    for (const c of list.slice(0, MAX_MESSAGE_CLEANINGS)) {
      await sendCleaningCard(ctx, c)
    }
  })

  bot.callbackQuery("info", async (ctx) => {
    await ctx.answerCallbackQuery()
    await ctx.reply(
      "ℹ️ *Mister Help Cleaner Bot*\n\nUsa il menu per vedere le pulizie assegnate.\nPer cambiare account, scrivi /start.",
      { parse_mode: "MarkdownV2" },
    )
  })

  // === Start cleaning ===
  bot.callbackQuery(/^start:(.+)$/, async (ctx) => {
    const cleaningId = ctx.match[1]
    const chatId = ctx.chat?.id.toString()
    if (!chatId) {
      await ctx.answerCallbackQuery()
      return
    }
    const cleaner = await findCleanerByChat(chatId)
    if (!cleaner) {
      await ctx.answerCallbackQuery({ text: "Non sei connesso" })
      return
    }
    const cleaning = await prisma.cleaning.findUnique({
      where: { id: cleaningId },
      select: { cleanerId: true, status: true },
    })
    if (!cleaning || cleaning.cleanerId !== cleaner.id) {
      await ctx.answerCallbackQuery({ text: "Pulizia non trovata" })
      return
    }
    if (cleaning.status !== CleaningStatus.SCHEDULED) {
      await ctx.answerCallbackQuery({ text: "Già iniziata" })
      return
    }
    if (!DEMO_MODE) {
      await prisma.cleaning.update({
        where: { id: cleaningId },
        data: { status: CleaningStatus.IN_PROGRESS, startedAt: new Date() },
      })
    }
    await ctx.answerCallbackQuery({ text: "Iniziata" })
    await ctx.reply("▶️ Pulizia iniziata. Buon lavoro!", {
      reply_markup: new InlineKeyboard()
        .text("✅ Completa", `complete:${cleaningId}`)
        .row()
        .text("⚠️ Segnala problema", `cln:report:${cleaningId}`),
    })
  })

  // === Complete cleaning — apre il tracker biancheria ===
  bot.callbackQuery(/^complete:(.+)$/, async (ctx) => {
    const cleaningId = ctx.match[1]
    const chatId = ctx.chat?.id.toString()
    if (!chatId) {
      await ctx.answerCallbackQuery()
      return
    }
    const cleaner = await findCleanerByChat(chatId)
    if (!cleaner) {
      await ctx.answerCallbackQuery({ text: "Non sei connesso" })
      return
    }
    const cleaning = await prisma.cleaning.findUnique({
      where: { id: cleaningId },
      include: {
        apartment: {
          select: { id: true, name: true, kit: true, customLinenItems: true },
        },
      },
    })
    if (!cleaning || cleaning.cleanerId !== cleaner.id) {
      await ctx.answerCallbackQuery({ text: "Pulizia non trovata" })
      return
    }
    if (cleaning.status === CleaningStatus.COMPLETED) {
      await ctx.answerCallbackQuery({ text: "Già completata" })
      return
    }

    const kitItems = cleaning.apartment.kit.filter((k) => k.quantity > 0)
    const customItems = cleaning.apartment.customLinenItems.filter(
      (c) => c.quantity > 0,
    )
    if (kitItems.length === 0 && customItems.length === 0) {
      // niente kit configurato: completa subito + photo prompt
      if (!DEMO_MODE) {
        await prisma.cleaning.update({
          where: { id: cleaningId },
          data: { status: CleaningStatus.COMPLETED, completedAt: new Date() },
        })
      }
      awaitingPhotoFor.set(chatId, cleaningId)
      await ctx.answerCallbackQuery({ text: "Completata" })
      await ctx.reply(
        "✅ Pulizia completata\\!\n\n📸 Manda ora la foto del *BAGNO* 🛁",
        {
          parse_mode: "MarkdownV2",
          reply_markup: new InlineKeyboard().text(
            "⏭️ Salta foto",
            `done:${cleaningId}`,
          ),
        },
      )
      return
    }

    const items: LinenSessionItem[] = [
      ...kitItems.map((k) => kitSessionItem(k.linenType, k.quantity)),
      ...customItems.map((c) => customSessionItem(c.id, c.name, c.quantity)),
    ].sort((a, b) => a.shortLabel.localeCompare(b.shortLabel))

    const session: LinenSession = {
      cleaningId,
      apartmentId: cleaning.apartment.id,
      apartmentName: cleaning.apartment.name,
      cleanerId: cleaner.id,
      cleanerName: cleaner.name,
      items,
      chatId,
      mode: "complete",
      currentPhase: "clean",
    }
    linenSessions.set(chatId, session)

    await ctx.answerCallbackQuery()
    const sent = await ctx.reply(buildLinenMessage(session, "clean"), {
      parse_mode: "MarkdownV2",
      reply_markup: buildLinenKeyboard(session, "clean"),
    })
    session.messageId = sent.message_id
  })

  // === Linen counters: inc/dec ===
  bot.callbackQuery(/^ln:(in|out):(inc|dec):(.+)$/, async (ctx) => {
    const direction = ctx.match[1] as "in" | "out"
    const action = ctx.match[2] as "inc" | "dec"
    const itemKey = ctx.match[3]
    const chatId = ctx.chat?.id.toString()
    if (!chatId) {
      await ctx.answerCallbackQuery()
      return
    }
    const session = linenSessions.get(chatId)
    if (!session) {
      await ctx.answerCallbackQuery({ text: "Sessione scaduta" })
      return
    }
    const item = session.items.find((i) => i.key === itemKey)
    if (!item) {
      await ctx.answerCallbackQuery()
      return
    }
    const key = direction === "in" ? "qtyIn" : "qtyOut"
    const next = action === "inc" ? item[key] + 1 : Math.max(0, item[key] - 1)
    item[key] = next
    await ctx.answerCallbackQuery()
    try {
      await ctx.editMessageText(
        buildLinenMessage(session, session.currentPhase),
        {
          parse_mode: "MarkdownV2",
          reply_markup: buildLinenKeyboard(session, session.currentPhase),
        },
      )
    } catch {
      // ignore: race su click veloci
    }
  })

  bot.callbackQuery("ln:noop", async (ctx) => {
    await ctx.answerCallbackQuery()
  })

  // === Linen phase switch (puliti <-> sporchi) ===
  bot.callbackQuery(/^ln:phase:(c|d):(.+)$/, async (ctx) => {
    const phaseFlag = ctx.match[1] as "c" | "d"
    const cleaningId = ctx.match[2]
    const chatId = ctx.chat?.id.toString()
    if (!chatId) {
      await ctx.answerCallbackQuery()
      return
    }
    const session = linenSessions.get(chatId)
    if (!session || session.cleaningId !== cleaningId) {
      await ctx.answerCallbackQuery({ text: "Sessione scaduta" })
      return
    }
    session.currentPhase = phaseFlag === "c" ? "clean" : "dirty"
    await ctx.answerCallbackQuery()
    try {
      await ctx.editMessageText(
        buildLinenMessage(session, session.currentPhase),
        {
          parse_mode: "MarkdownV2",
          reply_markup: buildLinenKeyboard(session, session.currentPhase),
        },
      )
    } catch {
      // ignore: race
    }
  })

  // === Linen save ===
  bot.callbackQuery(/^ln:save:(.+)$/, async (ctx) => {
    const cleaningId = ctx.match[1]
    const chatId = ctx.chat?.id.toString()
    if (!chatId) {
      await ctx.answerCallbackQuery()
      return
    }
    const session = linenSessions.get(chatId)
    if (!session || session.cleaningId !== cleaningId) {
      await ctx.answerCallbackQuery({ text: "Sessione scaduta" })
      return
    }

    const movements = session.items.filter((i) => i.qtyIn > 0 || i.qtyOut > 0)
    const totalIn = movements.reduce((acc, m) => acc + m.qtyIn, 0)
    const totalOut = movements.reduce((acc, m) => acc + m.qtyOut, 0)

    // Custom voci (linenType null) are shown/counted but not persisted to
    // LinenMovement/LinenStock — those tables are keyed on the LinenType enum.
    const persistable = movements.filter(
      (m): m is LinenSessionItem & { linenType: LinenType } =>
        m.linenType !== null,
    )

    const isEdit = session.mode === "edit"

    if (!DEMO_MODE) {
      try {
        const ops: Prisma.PrismaPromise<unknown>[] = []

        if (isEdit && session.originalMovements) {
          // Revert stock effect of old movements, then delete them.
          for (const om of session.originalMovements) {
            const delta = om.qtyIn - om.qtyOut
            if (delta !== 0) {
              ops.push(
                prisma.linenStock.upsert({
                  where: {
                    apartmentId_linenType: {
                      apartmentId: session.apartmentId,
                      linenType: om.linenType,
                    },
                  },
                  create: {
                    apartmentId: session.apartmentId,
                    linenType: om.linenType,
                    quantity: -delta,
                  },
                  update: {
                    quantity: { decrement: delta },
                  },
                }),
              )
            }
          }
          ops.push(
            prisma.linenMovement.deleteMany({
              where: { cleaningId: session.cleaningId },
            }),
          )
        }

        for (const m of persistable) {
          ops.push(
            prisma.linenMovement.create({
              data: {
                cleaningId: session.cleaningId,
                linenType: m.linenType,
                qtyIn: m.qtyIn,
                qtyOut: m.qtyOut,
              },
            }),
          )
        }
        for (const m of persistable) {
          ops.push(
            prisma.linenStock.upsert({
              where: {
                apartmentId_linenType: {
                  apartmentId: session.apartmentId,
                  linenType: m.linenType,
                },
              },
              create: {
                apartmentId: session.apartmentId,
                linenType: m.linenType,
                quantity: m.qtyIn - m.qtyOut,
              },
              update: {
                quantity: { increment: m.qtyIn - m.qtyOut },
              },
            }),
          )
        }

        if (!isEdit) {
          ops.push(
            prisma.cleaning.update({
              where: { id: session.cleaningId },
              data: { status: CleaningStatus.COMPLETED, completedAt: new Date() },
            }),
          )
        }

        await prisma.$transaction(ops)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        console.error("[cleaner-bot] linen save failed:", msg)
        await ctx.answerCallbackQuery({ text: "Errore salvataggio" })
        await ctx.reply("⚠️ Errore durante il salvataggio. Riprova.")
        return
      }
    }

    linenSessions.delete(chatId)
    await ctx.answerCallbackQuery({ text: DEMO_MODE ? "Demo" : "Salvato" })
    try {
      await ctx.editMessageReplyMarkup(undefined)
    } catch {
      // ignore
    }

    await ctx.reply(buildLinenRecap(session, totalIn, totalOut, DEMO_MODE), {
      parse_mode: "MarkdownV2",
      reply_markup: buildPostSaveKeyboard(session.cleaningId),
    })

    // Prompt photo flow (bagno first, then cucina).
    awaitingPhotoFor.set(chatId, session.cleaningId)
    await ctx.reply("📸 Ora manda la foto del *BAGNO* 🛁", {
      parse_mode: "MarkdownV2",
      reply_markup: new InlineKeyboard().text(
        "⏭️ Salta foto",
        `done:${session.cleaningId}`,
      ),
    })

    // Anomaly check (skip in DEMO_MODE — no DB write)
    if (!DEMO_MODE) {
      const anomalies = session.items
        .filter((i) => i.qtyOut < i.standard)
        .map((i) => ({
          linenType: i.linenType,
          label: i.fullLabel,
          expected: i.standard,
          actual: i.qtyOut,
        }))
      if (anomalies.length > 0) {
        const lines = anomalies.map(
          (a) => `- ${a.label}: ${a.actual}/${a.expected}`,
        )
        await createAlert({
          type: AlertType.LINEN_ANOMALY,
          severity: AlertSeverity.WARNING,
          title: `Biancheria mancante in ${session.apartmentName}`,
          message: `Cleaner ${session.cleanerName} ha registrato meno sporchi del previsto:\n${lines.join("\n")}`,
          contextJson: {
            cleaningId: session.cleaningId,
            apartmentId: session.apartmentId,
            cleanerId: session.cleanerId,
            anomalies,
          },
          dedupKey: `cleaning:${session.cleaningId}`,
        }).catch((err) => {
          const msg = err instanceof Error ? err.message : String(err)
          console.warn(`[cleaner-bot] alert creation failed: ${msg}`)
        })
      }
    }
  })

  // === Linen cancel ===
  bot.callbackQuery(/^ln:cancel:(.+)$/, async (ctx) => {
    const chatId = ctx.chat?.id.toString()
    if (chatId) linenSessions.delete(chatId)
    await ctx.answerCallbackQuery({ text: "Annullato" })
    try {
      await ctx.editMessageReplyMarkup(undefined)
    } catch {
      // ignore
    }
    await ctx.reply(
      "Tracker biancheria annullato. La pulizia resta in corso.",
      { reply_markup: MAIN_MENU },
    )
  })

  // === Edit linen (entro mezzanotte Rome) ===
  bot.callbackQuery(/^cln:edit:(.+)$/, async (ctx) => {
    const cleaningId = ctx.match[1]
    const chatId = ctx.chat?.id.toString()
    if (!chatId) {
      await ctx.answerCallbackQuery()
      return
    }
    const cleaner = await findCleanerByChat(chatId)
    if (!cleaner) {
      await ctx.answerCallbackQuery({ text: "Non sei connesso" })
      return
    }
    const cleaning = await prisma.cleaning.findUnique({
      where: { id: cleaningId },
      include: {
        apartment: {
          select: { id: true, name: true, kit: true },
        },
        movements: true,
      },
    })
    if (!cleaning || cleaning.cleanerId !== cleaner.id) {
      await ctx.answerCallbackQuery({ text: "Pulizia non trovata" })
      return
    }
    if (!DEMO_MODE && cleaning.status !== CleaningStatus.COMPLETED) {
      await ctx.answerCallbackQuery({ text: "Pulizia non completata" })
      return
    }
    if (!within24h(cleaning.completedAt)) {
      await ctx.answerCallbackQuery({ text: "Modifica scaduta" })
      await ctx.reply(
        "⏰ Sono passate più di 24 ore. Contatta il manager per correzioni.",
      )
      return
    }

    const movementsByType = new Map<LinenType, OriginalMovement>()
    for (const m of cleaning.movements) {
      movementsByType.set(m.linenType, {
        linenType: m.linenType,
        qtyIn: m.qtyIn,
        qtyOut: m.qtyOut,
      })
    }

    const kitByType = new Map<LinenType, number>()
    for (const k of cleaning.apartment.kit) {
      kitByType.set(k.linenType, k.quantity)
    }

    const allTypes = new Set<LinenType>([
      ...kitByType.keys(),
      ...movementsByType.keys(),
    ])

    const items: LinenSessionItem[] = Array.from(allTypes)
      .map((t) => {
        const mv = movementsByType.get(t)
        const item = kitSessionItem(t, kitByType.get(t) ?? 0)
        item.qtyIn = mv?.qtyIn ?? 0
        item.qtyOut = mv?.qtyOut ?? 0
        return item
      })
      .filter((i) => i.standard > 0 || i.qtyIn > 0 || i.qtyOut > 0)
      .sort((a, b) => a.shortLabel.localeCompare(b.shortLabel))

    if (items.length === 0) {
      await ctx.answerCallbackQuery({ text: "Niente da modificare" })
      return
    }

    const session: LinenSession = {
      cleaningId,
      apartmentId: cleaning.apartment.id,
      apartmentName: cleaning.apartment.name,
      cleanerId: cleaner.id,
      cleanerName: cleaner.name,
      items,
      chatId,
      mode: "edit",
      originalMovements: Array.from(movementsByType.values()),
      currentPhase: "clean",
    }
    linenSessions.set(chatId, session)

    await ctx.answerCallbackQuery()
    if (DEMO_MODE) {
      await ctx.reply(
        "🧪 DEMO_MODE: valori non precaricati. Inserisci di nuovo i numeri.",
      )
    }
    const sent = await ctx.reply(buildLinenMessage(session, "clean"), {
      parse_mode: "MarkdownV2",
      reply_markup: buildLinenKeyboard(session, "clean"),
    })
    session.messageId = sent.message_id
  })

  // === Segnala problema ===
  bot.callbackQuery(/^cln:report:(.+)$/, async (ctx) => {
    const cleaningId = ctx.match[1]
    const chatId = ctx.chat?.id.toString()
    if (!chatId) {
      await ctx.answerCallbackQuery()
      return
    }
    const cleaner = await findCleanerByChat(chatId)
    if (!cleaner) {
      await ctx.answerCallbackQuery({ text: "Non sei connesso" })
      return
    }
    const cleaning = await prisma.cleaning.findUnique({
      where: { id: cleaningId },
      include: {
        apartment: { select: { id: true, name: true } },
      },
    })
    if (!cleaning || cleaning.cleanerId !== cleaner.id) {
      await ctx.answerCallbackQuery({ text: "Pulizia non trovata" })
      return
    }
    awaitingReportFor.set(chatId, {
      cleaningId,
      apartmentId: cleaning.apartment.id,
      apartmentName: cleaning.apartment.name,
      cleanerId: cleaner.id,
      cleanerName: cleaner.name,
    })
    await ctx.answerCallbackQuery()
    await ctx.reply(
      `⚠️ Segnala problema per *${escapeMd(cleaning.apartment.name)}*\\.\n\nDescrivi il problema in un messaggio \\(es\\. lampadina rotta, perdita rubinetto, sporco non rimovibile\\)\\.`,
      { parse_mode: "MarkdownV2" },
    )
  })

  bot.callbackQuery(/^photo:(.+)$/, async (ctx) => {
    const cleaningId = ctx.match[1]
    const chatId = ctx.chat?.id.toString()
    if (!chatId) {
      await ctx.answerCallbackQuery()
      return
    }
    awaitingPhotoFor.set(chatId, cleaningId)
    await ctx.answerCallbackQuery()
    await ctx.reply("📷 Invia la foto della pulizia.")
  })

  bot.callbackQuery(/^done:(.+)$/, async (ctx) => {
    const chatId = ctx.chat?.id.toString()
    if (chatId) awaitingPhotoFor.delete(chatId)
    await ctx.answerCallbackQuery({ text: "OK" })
    await ctx.reply("Perfetto, alla prossima!", { reply_markup: MAIN_MENU })
  })

  // === Photo upload: bagno → cucina → notify host ===
  bot.on("message:photo", async (ctx) => {
    const chatId = ctx.chat.id.toString()
    const cleaner = await findCleanerByChat(chatId)
    if (!cleaner) {
      await ctx.reply("Non sei connesso. Invia il tuo PIN.")
      return
    }
    const cleaningId = awaitingPhotoFor.get(chatId)
    if (!cleaningId) {
      await ctx.reply(
        "Foto ricevuta ma nessuna pulizia in attesa. Usa il menu /menu.",
      )
      return
    }
    const photos = ctx.message.photo
    const largest = photos[photos.length - 1]
    if (!largest) return

    const cleaning = await prisma.cleaning.findUnique({
      where: { id: cleaningId },
      select: {
        cleanerId: true,
        photoBathroomUrl: true,
        photoKitchenUrl: true,
      },
    })
    if (!cleaning || cleaning.cleanerId !== cleaner.id) {
      await ctx.reply("Pulizia non trovata.")
      return
    }

    let kind: "bathroom" | "kitchen"
    if (!cleaning.photoBathroomUrl) kind = "bathroom"
    else if (!cleaning.photoKitchenUrl) kind = "kitchen"
    else {
      await ctx.reply("Hai già caricato bagno e cucina per questa pulizia.")
      awaitingPhotoFor.delete(chatId)
      return
    }

    if (!isSupabaseConfigured()) {
      await ctx.reply(
        "⚠️ Storage foto non configurato. Avvisa l'amministratore.",
      )
      return
    }

    // Download from Telegram CDN.
    let buffer: Buffer
    try {
      const file = await ctx.api.getFile(largest.file_id)
      if (!file.file_path) throw new Error("file_path mancante")
      const dl = await fetch(
        `https://api.telegram.org/file/bot${token}/${file.file_path}`,
      )
      if (!dl.ok) throw new Error(`Telegram download HTTP ${dl.status}`)
      buffer = Buffer.from(await dl.arrayBuffer())
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error("[cleaner-bot] telegram download fail:", msg)
      await ctx.reply("⚠️ Impossibile scaricare la foto. Riprova.")
      return
    }

    // Upload to Supabase Storage.
    let publicUrl: string
    try {
      const result = await uploadCleaningPhoto(cleaningId, kind, buffer)
      publicUrl = result.publicUrl
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error("[cleaner-bot] supabase upload fail:", msg)
      await ctx.reply("⚠️ Errore upload foto. Riprova.")
      return
    }

    // Save URL (photo URLs are metadata, not stock-critical: written even in DEMO_MODE).
    try {
      await prisma.cleaning.update({
        where: { id: cleaningId },
        data:
          kind === "bathroom"
            ? { photoBathroomUrl: publicUrl }
            : { photoKitchenUrl: publicUrl },
      })
      if (DEMO_MODE) {
        console.log(
          `[cleaner-bot] DEMO_MODE: photo ${kind} URL salvato comunque (metadata pulizia, non LinenStock)`,
        )
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error("[cleaner-bot] DB save fail:", msg)
      await ctx.reply("⚠️ Errore salvataggio. Riprova.")
      return
    }

    if (kind === "bathroom") {
      await ctx.reply(
        "✅ Bagno ricevuto\\.\n\n📸 Ora manda la foto della *CUCINA* 🍳",
        {
          parse_mode: "MarkdownV2",
          reply_markup: new InlineKeyboard().text(
            "⏭️ Salta foto",
            `done:${cleaningId}`,
          ),
        },
      )
      return
    }

    // Kitchen done → notify host.
    awaitingPhotoFor.delete(chatId)
    await ctx.reply("✅ Cucina ricevuta. Foto inoltrate al proprietario.", {
      reply_markup: MAIN_MENU,
    })

    try {
      const full = await prisma.cleaning.findUnique({
        where: { id: cleaningId },
        include: {
          apartment: {
            select: {
              name: true,
              hostId: true,
              host: {
                select: { id: true, name: true, telegramChatId: true },
              },
            },
          },
          cleaner: { select: { name: true } },
        },
      })
      if (full && full.photoBathroomUrl && full.photoKitchenUrl) {
        const res = await sendCleaningPhotosToHost(
          full.apartment.host,
          {
            id: full.id,
            scheduledFor: full.scheduledFor,
            completedAt: full.completedAt,
            apartment: {
              name: full.apartment.name,
              hostId: full.apartment.hostId,
            },
            cleaner: full.cleaner,
          },
          {
            bathroomUrl: full.photoBathroomUrl,
            kitchenUrl: full.photoKitchenUrl,
          },
        )
        if (!res.sent) {
          console.warn("[cleaner-bot] host notify skipped:", res.reason)
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error("[cleaner-bot] host notify error:", msg)
    }
  })

  return bot
}

function buildLinenRecap(
  session: LinenSession,
  totalIn: number,
  totalOut: number,
  demo: boolean,
): string {
  const items = session.items.filter((it) => it.qtyIn > 0 || it.qtyOut > 0)
  const lines: string[] = []
  if (demo) {
    lines.push(DEMO_BANNER_LINE, "")
  }
  lines.push(`✅ *Pulizia salvata — ${escapeMd(session.apartmentName)}*`, "")
  if (items.length > 0) {
    const maxLabel = Math.max(...items.map((it) => it.shortLabel.length))
    lines.push("```")
    for (const it of items) {
      const label = it.shortLabel.padEnd(maxLabel)
      lines.push(
        `${label}  +${it.qtyIn} ${pluralizePulito(it.qtyIn)} / -${it.qtyOut} ${pluralizeSporco(it.qtyOut)}`,
      )
    }
    lines.push("```")
  } else {
    lines.push("_Nessun movimento registrato\\._")
  }
  lines.push("")
  lines.push(
    `*Totale:* ${totalIn} puliti messi, ${totalOut} sporchi presi`,
  )
  return lines.join("\n")
}

function buildPostSaveKeyboard(cleaningId: string): InlineKeyboard {
  return new InlineKeyboard()
    .text("✏️ Modifica biancheria", `cln:edit:${cleaningId}`)
    .row()
    .text("⚠️ Segnala problema", `cln:report:${cleaningId}`)
}

function buildLinenMessage(session: LinenSession, phase: LinenPhase): string {
  const aptName = escapeMd(session.apartmentName)
  if (phase === "clean") {
    const lines = [
      `🧺 *Quanti PULITI hai messo\\? — ${aptName}*`,
      "",
    ]
    for (const it of session.items) {
      lines.push(
        `${escapeMd(it.fullLabel)} \\(std ${it.standard}\\): ${it.qtyIn}`,
      )
    }
    return lines.join("\n")
  }
  const lines = [
    `🧹 *Quanti SPORCHI hai PRESO\\? — ${aptName}*`,
    "",
  ]
  for (const it of session.items) {
    lines.push(`${escapeMd(it.fullLabel)}: ${it.qtyOut}`)
  }
  return lines.join("\n")
}

function buildLinenKeyboard(
  session: LinenSession,
  phase: LinenPhase,
): InlineKeyboard {
  const kb = new InlineKeyboard()
  if (phase === "clean") {
    for (const it of session.items) {
      kb
        .text(`${it.shortLabel} P:${it.qtyIn}`, "ln:noop")
        .text("−", `ln:in:dec:${it.key}`)
        .text("+", `ln:in:inc:${it.key}`)
        .row()
    }
    kb.text("➡️ Avanti agli sporchi", `ln:phase:d:${session.cleaningId}`).row()
    kb.text("❌ Annulla", `ln:cancel:${session.cleaningId}`)
    return kb
  }
  for (const it of session.items) {
    kb
      .text(`${it.shortLabel} S:${it.qtyOut}`, "ln:noop")
      .text("−", `ln:out:dec:${it.key}`)
      .text("+", `ln:out:inc:${it.key}`)
      .row()
  }
  kb.text("⬅️ Torna ai puliti", `ln:phase:c:${session.cleaningId}`).row()
  kb.text("✅ Salva e completa", `ln:save:${session.cleaningId}`).row()
  kb.text("❌ Annulla", `ln:cancel:${session.cleaningId}`)
  return kb
}
