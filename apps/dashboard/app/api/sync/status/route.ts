import { NextResponse } from "next/server"

const WORKER_TIMEOUT_MS = 3000

type WorkerHealth = {
  status?: string
  schedule?: string
  isRunning?: boolean
  runCount?: number
  lastSync?: {
    startedAt: string
    finishedAt: string
    durationMs: number
    success: boolean
    counts?: Record<string, number>
    warnings?: number
    error?: string
  } | null
}

export async function GET() {
  const workerUrl = process.env.WORKER_URL
  if (!workerUrl) {
    return NextResponse.json({ offline: true, reason: "WORKER_URL non configurato" })
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), WORKER_TIMEOUT_MS)

  try {
    const res = await fetch(`${workerUrl.replace(/\/$/, "")}/health`, {
      method: "GET",
      signal: controller.signal,
      cache: "no-store",
    })
    if (!res.ok) {
      return NextResponse.json({
        offline: true,
        reason: `Worker ha risposto ${res.status}`,
      })
    }
    const body = (await res.json()) as WorkerHealth
    return NextResponse.json({
      offline: false,
      schedule: body.schedule ?? null,
      isRunning: body.isRunning ?? false,
      runCount: body.runCount ?? 0,
      lastSync: body.lastSync ?? null,
    })
  } catch (err) {
    const isAbort =
      err instanceof Error &&
      (err.name === "AbortError" || err.name === "TimeoutError")
    return NextResponse.json({
      offline: true,
      reason: isAbort ? "timeout" : "worker non raggiungibile",
    })
  } finally {
    clearTimeout(timeout)
  }
}
