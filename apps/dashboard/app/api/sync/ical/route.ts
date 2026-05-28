import { NextResponse } from "next/server"

const WORKER_TIMEOUT_MS = 5000

export async function POST() {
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
    const res = await fetch(`${workerUrl.replace(/\/$/, "")}/ical/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      cache: "no-store",
    })

    const body = (await res.json().catch(() => null)) as
      | { status?: string; triggeredAt?: string; error?: string }
      | null

    if (res.status === 202) {
      return NextResponse.json(
        {
          success: true,
          status: body?.status ?? "started",
          triggeredAt: body?.triggeredAt,
        },
        { status: 202 },
      )
    }

    if (res.status === 409) {
      return NextResponse.json(
        { success: false, error: body?.error ?? "iCal sync già in corso" },
        { status: 409 },
      )
    }

    return NextResponse.json(
      {
        success: false,
        error: body?.error ?? `Worker ha risposto ${res.status}`,
      },
      { status: 502 },
    )
  } catch (err) {
    const isAbort =
      err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError")
    return NextResponse.json(
      {
        success: false,
        error: isAbort
          ? "Worker non raggiungibile (timeout)"
          : "Worker offline",
      },
      { status: 503 },
    )
  } finally {
    clearTimeout(timeout)
  }
}
