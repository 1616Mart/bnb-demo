import type { Bot } from "grammy"

let hostBot: Bot | null = null

export function setHostBot(bot: Bot | null): void {
  hostBot = bot
}

function escapeMd(text: string): string {
  return text.replace(/([_*\[\]()~`>#+=|{}.!\\-])/g, "\\$1")
}

const TIME_FMT = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
})

export type CleaningForHostNotify = {
  id: string
  scheduledFor: Date
  completedAt: Date | null
  apartment: { name: string; hostId: string }
  cleaner: { name: string } | null
}

export type HostForNotify = {
  id: string
  name: string
  telegramChatId: string | null
}

/**
 * Invia all'host le foto bagno + cucina con un messaggio di intestazione.
 * No-op se host bot non configurato o l'host non ha telegramChatId.
 */
export async function sendCleaningPhotosToHost(
  host: HostForNotify,
  cleaning: CleaningForHostNotify,
  photos: { bathroomUrl: string; kitchenUrl: string },
): Promise<{ sent: boolean; reason?: string }> {
  if (!hostBot) return { sent: false, reason: "host-bot non configurato" }
  if (!host.telegramChatId) return { sent: false, reason: "host senza telegram" }

  const when = cleaning.completedAt ?? new Date()
  const headerLines = [
    `🏠 *${escapeMd(cleaning.apartment.name)}*`,
    `Pulizia completata${
      cleaning.cleaner ? ` da ${escapeMd(cleaning.cleaner.name)}` : ""
    } alle ${escapeMd(TIME_FMT.format(when))}\\.`,
    "",
    "Foto bagno e cucina allegate qui sotto 📸",
  ]
  try {
    await hostBot.api.sendMessage(host.telegramChatId, headerLines.join("\n"), {
      parse_mode: "MarkdownV2",
    })
    await hostBot.api.sendPhoto(host.telegramChatId, photos.bathroomUrl, {
      caption: "🛁 Bagno",
    })
    await hostBot.api.sendPhoto(host.telegramChatId, photos.kitchenUrl, {
      caption: "🍳 Cucina",
    })
    return { sent: true }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { sent: false, reason: msg }
  }
}
