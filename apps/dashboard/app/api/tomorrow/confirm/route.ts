import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { tomorrowRomeWindow } from "@/lib/rome-tz"

const WORKER_TIMEOUT_MS = 30_000

type NotifyOutcome = {
  ok: boolean
  notified?: number
  candidates?: number
  error?: string
}

async function callWorker(
  workerUrl: string,
  path: string,
): Promise<NotifyOutcome> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), WORKER_TIMEOUT_MS)
  try {
    const res = await fetch(`${workerUrl.replace(/\/$/, "")}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      cache: "no-store",
    })
    const body = (await res.json().catch(() => null)) as
      | {
          status?: string
          notified?: number
          candidates?: number
          error?: string
        }
      | null
    if (!res.ok) {
      return {
        ok: false,
        error: body?.error ?? `Worker ${res.status}`,
      }
    }
    return {
      ok: true,
      notified: body?.notified ?? 0,
      candidates: body?.candidates ?? 0,
    }
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === "AbortError" || err.name === "TimeoutError")
    return {
      ok: false,
      error: isAbort ? "Worker timeout" : "Worker offline",
    }
  } finally {
    clearTimeout(timeout)
  }
}

export async function POST() {
  const { start, end } = tomorrowRomeWindow()

  const [cleanings, deliveries] = await Promise.all([
    prisma.cleaning.findMany({
      where: {
        scheduledFor: { gte: start, lt: end },
        status: { in: ["SCHEDULED", "IN_PROGRESS"] },
      },
      select: { id: true, cleanerId: true },
    }),
    prisma.delivery.findMany({
      where: {
        scheduledFor: { gte: start, lt: end },
        status: { in: ["SCHEDULED", "PROBLEM"] },
      },
      select: { id: true, courierId: true },
    }),
  ])

  if (cleanings.length === 0 && deliveries.length === 0) {
    return NextResponse.json(
      {
        success: false,
        error: "Nessuna pulizia o consegna in programma per domani",
      },
      { status: 400 },
    )
  }

  // Assegnazione parziale consentita: si invia solo a chi è già assegnato.
  // Le cleaning/consegne ancora senza cleaner/fattorino NON bloccano l'invio,
  // restano in attesa di un secondo round.
  const assignedCleanings = cleanings.filter((c) => c.cleanerId).length
  const assignedDeliveries = deliveries.filter((d) => d.courierId).length
  if (assignedCleanings === 0 && assignedDeliveries === 0) {
    return NextResponse.json(
      {
        success: false,
        error: "Assegna almeno un cleaner o un fattorino prima di inviare",
      },
      { status: 400 },
    )
  }

  const workerUrl = process.env.WORKER_URL
  if (!workerUrl) {
    return NextResponse.json(
      { success: false, error: "WORKER_URL non configurato" },
      { status: 500 },
    )
  }

  // Chiama il worker solo per la categoria con almeno un assegnato. Il worker
  // filtra a sua volta per cleanerId/courierId non null, quindi il Telegram
  // parte esclusivamente verso chi è davvero assegnato.
  const [cleaningsResult, couriersResult] = await Promise.all([
    assignedCleanings > 0
      ? callWorker(workerUrl, "/notify-tomorrow")
      : Promise.resolve<NotifyOutcome | null>(null),
    assignedDeliveries > 0
      ? callWorker(workerUrl, "/notify-couriers-tomorrow")
      : Promise.resolve<NotifyOutcome | null>(null),
  ])

  const errors: string[] = []
  if (cleaningsResult && !cleaningsResult.ok && cleaningsResult.error) {
    errors.push(`Pulizie: ${cleaningsResult.error}`)
  }
  if (couriersResult && !couriersResult.ok && couriersResult.error) {
    errors.push(`Consegne: ${couriersResult.error}`)
  }

  const anySuccess =
    (cleaningsResult?.ok ?? false) || (couriersResult?.ok ?? false)
  if (!anySuccess) {
    return NextResponse.json(
      { success: false, error: errors.join(" · ") || "Worker non raggiungibile" },
      { status: 502 },
    )
  }

  return NextResponse.json({
    success: true,
    data: {
      cleanings: cleaningsResult?.ok
        ? {
            notified: cleaningsResult.notified ?? 0,
            candidates: cleaningsResult.candidates ?? 0,
          }
        : null,
      couriers: couriersResult?.ok
        ? {
            notified: couriersResult.notified ?? 0,
            candidates: couriersResult.candidates ?? 0,
          }
        : null,
      partialErrors: errors.length > 0 ? errors : undefined,
    },
  })
}
