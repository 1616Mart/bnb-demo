import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { tomorrowRomeWindow } from "@/lib/rome-tz"

const WORKER_TIMEOUT_MS = 30_000

export async function POST() {
  const { start, end } = tomorrowRomeWindow()

  const cleanings = await prisma.cleaning.findMany({
    where: {
      scheduledFor: { gte: start, lt: end },
      status: { in: ["SCHEDULED", "IN_PROGRESS"] },
    },
    select: { id: true, cleanerId: true },
  })

  if (cleanings.length === 0) {
    return NextResponse.json(
      { success: false, error: "Nessuna pulizia in programma per domani" },
      { status: 400 },
    )
  }

  const unassigned = cleanings.filter((c) => !c.cleanerId)
  if (unassigned.length > 0) {
    return NextResponse.json(
      {
        success: false,
        error: `${unassigned.length} cleaning ancora senza cleaner assegnato`,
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

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), WORKER_TIMEOUT_MS)

  try {
    const res = await fetch(`${workerUrl.replace(/\/$/, "")}/notify-tomorrow`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      cache: "no-store",
    })
    const body = (await res.json().catch(() => null)) as
      | { status?: string; notified?: number; candidates?: number; error?: string }
      | null

    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          error: body?.error ?? `Worker ha risposto ${res.status}`,
        },
        { status: 502 },
      )
    }

    return NextResponse.json({
      success: true,
      data: {
        notified: body?.notified ?? 0,
        candidates: body?.candidates ?? 0,
      },
    })
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === "AbortError" || err.name === "TimeoutError")
    return NextResponse.json(
      {
        success: false,
        error: isAbort ? "Worker non raggiungibile (timeout)" : "Worker offline",
      },
      { status: 503 },
    )
  } finally {
    clearTimeout(timeout)
  }
}
