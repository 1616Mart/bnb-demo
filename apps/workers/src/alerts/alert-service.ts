import type { Bot } from "grammy"
import { InlineKeyboard } from "grammy"

import {
  AlertSeverity,
  AlertType,
  type Alert,
  type Prisma,
} from "@bnb-ops/db"

import { prisma } from "../airtable-sync.js"

const DEDUP_WINDOW_MS = 6 * 60 * 60 * 1000 // 6h

export type CreateAlertInput = {
  type: AlertType
  severity?: AlertSeverity
  title: string
  message: string
  contextJson?: Prisma.InputJsonValue
  /** Chiave di deduplica per gli alert con cooldown (es. apartmentId, linenType). */
  dedupKey?: string
}

let managerBotRef: Bot | null = null

export function setManagerBot(bot: Bot | null): void {
  managerBotRef = bot
}

function escapeMd(text: string): string {
  return text.replace(/([_*\[\]()~`>#+=|{}.!\\-])/g, "\\$1")
}

function severityEmoji(s: AlertSeverity): string {
  if (s === AlertSeverity.ERROR) return "🚨"
  if (s === AlertSeverity.WARNING) return "⚠️"
  return "ℹ️"
}

const DEDUP_TYPES = new Set<AlertType>([
  AlertType.STOCK_LOW,
  AlertType.LINEN_ANOMALY,
])

async function recentDuplicate(
  type: AlertType,
  dedupKey: string | undefined,
): Promise<boolean> {
  if (!dedupKey) return false
  if (!DEDUP_TYPES.has(type)) return false
  const since = new Date(Date.now() - DEDUP_WINDOW_MS)
  const existing = await prisma.alert.findFirst({
    where: {
      type,
      createdAt: { gte: since },
      contextJson: { path: ["dedupKey"], equals: dedupKey },
    },
    select: { id: true },
  })
  return existing != null
}

export async function createAlert(input: CreateAlertInput): Promise<Alert | null> {
  if (await recentDuplicate(input.type, input.dedupKey)) {
    return null
  }
  const baseContext =
    (input.contextJson as Record<string, unknown> | undefined) ?? {}
  const contextWithKey: Prisma.InputJsonValue = {
    ...baseContext,
    ...(input.dedupKey ? { dedupKey: input.dedupKey } : {}),
  }
  const alert = await prisma.alert.create({
    data: {
      type: input.type,
      severity: input.severity ?? AlertSeverity.INFO,
      title: input.title,
      message: input.message,
      contextJson: contextWithKey,
    },
  })
  await notifyManagers(alert).catch((err) => {
    const msg = err instanceof Error ? err.message : String(err)
    console.error(`[alert] notifyManagers failed: ${msg}`)
  })
  return alert
}

export async function notifyManagers(alert: Alert): Promise<void> {
  if (!managerBotRef) {
    console.log(
      `[alert] manager bot non disponibile, alert ${alert.id} solo in DB`,
    )
    return
  }
  const managers = await prisma.manager.findMany({
    where: { active: true, telegramChatId: { not: null } },
    select: { id: true, name: true, telegramChatId: true },
  })
  if (managers.length === 0) return

  const emoji = severityEmoji(alert.severity)
  const text = [
    `${emoji} *${escapeMd(alert.title)}*`,
    "",
    escapeMd(alert.message),
  ].join("\n")
  const kb = new InlineKeyboard().text("✓ Segna come risolto", `ack:${alert.id}`)

  for (const m of managers) {
    if (!m.telegramChatId) continue
    try {
      await managerBotRef.api.sendMessage(m.telegramChatId, text, {
        parse_mode: "MarkdownV2",
        reply_markup: kb,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.warn(`[alert] notify ${m.name} failed: ${msg}`)
    }
  }
}

export async function acknowledgeAlert(
  alertId: string,
  managerName: string,
): Promise<Alert | null> {
  const existing = await prisma.alert.findUnique({ where: { id: alertId } })
  if (!existing) return null
  if (existing.acknowledged) return existing
  return prisma.alert.update({
    where: { id: alertId },
    data: {
      acknowledged: true,
      acknowledgedAt: new Date(),
      acknowledgedBy: managerName,
    },
  })
}
