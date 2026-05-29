import { Bot, type Context, GrammyError, HttpError, InlineKeyboard } from "grammy"

import { AlertSeverity, AlertType, CleaningStatus, LinenType, type Cleaner } from "@bnb-ops/db"

import { prisma } from "../airtable-sync.js"
import { createAlert } from "../alerts/alert-service.js"

const LINEN_SHORT: Record<LinenType, string> = {
  LENZUOLO_MATRIMONIALE: "Lenz mat",
  LENZUOLO_FRANCESE: "Lenz fra",
  LENZUOLO_SINGOLO: "Lenz sin",
  FEDERA: "Federa",
  COPRIPIUMINO_MATRIMONIALE: "Cop mat",
  COPRIPIUMINO_SINGOLO: "Cop sin",
  ASCIUGAMANO_DOCCIA: "Asc doccia",
  ASCIUGAMANO_VISO: "Asc viso",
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
  ASCIUGAMANO_BIDET: "Asciugamano bidet",
  SCENDIBAGNO: "Scendibagno",
  TORCIONE_CUCINA: "Torcione cucina",
  CARTA_IGIENICA: "Carta igienica",
}

type LinenSessionItem = {
  linenType: LinenType
  standard: number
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
}

const linenSessions = new Map<string, LinenSession>()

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
): InlineKeyboard | undefined {
  if (status === CleaningStatus.SCHEDULED) {
    return new InlineKeyboard().text("▶️ Inizia", `start:${cleaningId}`)
  }
  if (status === CleaningStatus.IN_PROGRESS) {
    return new InlineKeyboard().text("✅ Completa", `complete:${cleaningId}`)
  }
  return undefined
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
      status: { in: ["SCHEDULED", "IN_PROGRESS"] },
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
    reply_markup: cleaningKeyboard(cleaning.id, cleaning.status),
    parse_mode: "MarkdownV2",
  })
}

function escapeMd(text: string): string {
  // MarkdownV2 escape (caratteri speciali)
  return text.replace(/([_*\[\]()~`>#+=|{}.!\\-])/g, "\\$1")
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
    await bot.api.sendMessage(
      chatId,
      `🌅 Buongiorno *${escapeMd(cleaner.name)}*\\!\nHai ${list.length} puliz${
        list.length === 1 ? "ia" : "ie"
      } in programma oggi:`,
      { parse_mode: "MarkdownV2" },
    )
    for (const cleaning of list.slice(0, MAX_MESSAGE_CLEANINGS)) {
      const lines = [
        `🏠 *${escapeMd(cleaning.apartment.name)}*`,
        `📍 ${escapeMd(cleaning.apartment.address)}`,
      ]
      if (cleaning.notes) lines.push(`📝 ${escapeMd(cleaning.notes)}`)
      await bot.api.sendMessage(chatId, lines.join("\n"), {
        reply_markup: cleaningKeyboard(cleaning.id, cleaning.status),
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
    await prisma.cleaning.update({
      where: { id: cleaningId },
      data: { status: CleaningStatus.IN_PROGRESS, startedAt: new Date() },
    })
    await ctx.answerCallbackQuery({ text: "Iniziata" })
    await ctx.reply("▶️ Pulizia iniziata. Buon lavoro!", {
      reply_markup: new InlineKeyboard().text(
        "✅ Completa",
        `complete:${cleaningId}`,
      ),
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
          select: { id: true, name: true, kit: true },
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
    if (kitItems.length === 0) {
      // niente kit configurato: completa subito + photo prompt
      await prisma.cleaning.update({
        where: { id: cleaningId },
        data: { status: CleaningStatus.COMPLETED, completedAt: new Date() },
      })
      awaitingPhotoFor.set(chatId, cleaningId)
      await ctx.answerCallbackQuery({ text: "Completata" })
      await ctx.reply("✅ Completata! Vuoi caricare una foto?", {
        reply_markup: new InlineKeyboard()
          .text("📷 Carica foto", `photo:${cleaningId}`)
          .text("✅ Ho finito", `done:${cleaningId}`),
      })
      return
    }

    const items: LinenSessionItem[] = kitItems
      .map((k) => ({
        linenType: k.linenType,
        standard: k.quantity,
        qtyIn: 0,
        qtyOut: 0,
      }))
      .sort((a, b) =>
        LINEN_SHORT[a.linenType].localeCompare(LINEN_SHORT[b.linenType]),
      )

    const session: LinenSession = {
      cleaningId,
      apartmentId: cleaning.apartment.id,
      apartmentName: cleaning.apartment.name,
      cleanerId: cleaner.id,
      cleanerName: cleaner.name,
      items,
      chatId,
    }
    linenSessions.set(chatId, session)

    await ctx.answerCallbackQuery()
    const sent = await ctx.reply(buildLinenMessage(session), {
      parse_mode: "MarkdownV2",
      reply_markup: buildLinenKeyboard(session),
    })
    session.messageId = sent.message_id
  })

  // === Linen counters: inc/dec ===
  bot.callbackQuery(/^ln:(in|out):(inc|dec):(.+)$/, async (ctx) => {
    const direction = ctx.match[1] as "in" | "out"
    const action = ctx.match[2] as "inc" | "dec"
    const linenType = ctx.match[3] as LinenType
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
    const item = session.items.find((i) => i.linenType === linenType)
    if (!item) {
      await ctx.answerCallbackQuery()
      return
    }
    const key = direction === "in" ? "qtyIn" : "qtyOut"
    const next = action === "inc" ? item[key] + 1 : Math.max(0, item[key] - 1)
    item[key] = next
    await ctx.answerCallbackQuery()
    try {
      await ctx.editMessageText(buildLinenMessage(session), {
        parse_mode: "MarkdownV2",
        reply_markup: buildLinenKeyboard(session),
      })
    } catch {
      // ignore: race su click veloci
    }
  })

  bot.callbackQuery("ln:noop", async (ctx) => {
    await ctx.answerCallbackQuery()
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

    try {
      await prisma.$transaction([
        ...movements.map((m) =>
          prisma.linenMovement.create({
            data: {
              cleaningId: session.cleaningId,
              linenType: m.linenType,
              qtyIn: m.qtyIn,
              qtyOut: m.qtyOut,
            },
          }),
        ),
        ...movements.map((m) =>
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
        ),
        prisma.cleaning.update({
          where: { id: session.cleaningId },
          data: { status: CleaningStatus.COMPLETED, completedAt: new Date() },
        }),
      ])
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error("[cleaner-bot] linen save failed:", msg)
      await ctx.answerCallbackQuery({ text: "Errore salvataggio" })
      await ctx.reply("⚠️ Errore durante il salvataggio. Riprova.")
      return
    }

    linenSessions.delete(chatId)
    awaitingPhotoFor.set(chatId, session.cleaningId)
    await ctx.answerCallbackQuery({ text: "Salvato" })
    try {
      await ctx.editMessageReplyMarkup(undefined)
    } catch {
      // ignore
    }
    await ctx.reply(
      `✅ Pulizia completata!\nBiancheria registrata: ${totalIn} puliti, ${totalOut} sporchi.\n\nVuoi caricare una foto?`,
      {
        reply_markup: new InlineKeyboard()
          .text("📷 Carica foto", `photo:${session.cleaningId}`)
          .text("✅ Ho finito", `done:${session.cleaningId}`),
      },
    )

    // Anomaly check (fuori transazione)
    const anomalies = session.items
      .filter((i) => i.qtyOut < i.standard)
      .map((i) => ({
        linenType: i.linenType,
        expected: i.standard,
        actual: i.qtyOut,
      }))
    if (anomalies.length > 0) {
      const lines = anomalies.map(
        (a) =>
          `- ${LINEN_LABEL_FULL[a.linenType]}: ${a.actual}/${a.expected}`,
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

  // === Photo upload ===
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

    const update: { photoBathroomUrl?: string; photoKitchenUrl?: string } = {}
    if (!cleaning.photoBathroomUrl) {
      update.photoBathroomUrl = `tg:${largest.file_id}`
    } else if (!cleaning.photoKitchenUrl) {
      update.photoKitchenUrl = `tg:${largest.file_id}`
    } else {
      await ctx.reply("Hai già caricato 2 foto per questa pulizia.")
      return
    }
    await prisma.cleaning.update({
      where: { id: cleaningId },
      data: update,
    })
    await ctx.reply("📷 Foto ricevuta, grazie!", {
      reply_markup: new InlineKeyboard()
        .text("📷 Altra foto", `photo:${cleaningId}`)
        .text("✅ Ho finito", `done:${cleaningId}`),
    })
  })

  return bot
}

function buildLinenMessage(session: LinenSession): string {
  const lines = [
    `📝 *Registra biancheria — ${escapeMd(session.apartmentName)}*`,
    "",
    "Usa i bottoni per registrare puliti consegnati e sporchi raccolti\\.",
    "",
  ]
  for (const it of session.items) {
    lines.push(
      `*${escapeMd(LINEN_LABEL_FULL[it.linenType])}* \\(std ${it.standard}\\)`,
    )
    lines.push(`  puliti: ${it.qtyIn} · sporchi: ${it.qtyOut}`)
  }
  return lines.join("\n")
}

function buildLinenKeyboard(session: LinenSession): InlineKeyboard {
  const kb = new InlineKeyboard()
  for (const it of session.items) {
    const shortLabel = LINEN_SHORT[it.linenType]
    kb
      .text(`${shortLabel} P:${it.qtyIn}`, "ln:noop")
      .text("−", `ln:in:dec:${it.linenType}`)
      .text("+", `ln:in:inc:${it.linenType}`)
      .row()
      .text(`${shortLabel} S:${it.qtyOut}`, "ln:noop")
      .text("−", `ln:out:dec:${it.linenType}`)
      .text("+", `ln:out:inc:${it.linenType}`)
      .row()
  }
  kb.text("✅ Salva e completa", `ln:save:${session.cleaningId}`).row()
  kb.text("❌ Annulla", `ln:cancel:${session.cleaningId}`)
  return kb
}
