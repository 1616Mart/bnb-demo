import ical from "node-ical"

const FETCH_TIMEOUT_MS = 15_000
const MAX_RETRIES = 2
const RETRY_BACKOFF_MS = [1_000, 3_000]

const BLOCKING_SUMMARY = /not available|blocked|airbnb \(not available\)/i

export type RawIcalEvent = {
  uid: string
  summary: string | null
  description: string | null
  checkIn: Date
  checkOut: Date
  status: "CONFIRMED" | "CANCELLED"
  lastModified: Date | null
}

export class IcalFetchError extends Error {
  constructor(message: string, public readonly url: string) {
    super(message)
    this.name = "IcalFetchError"
  }
}

async function fetchText(url: string): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "text/calendar, text/plain;q=0.9, */*;q=0.5" },
    })
    if (!res.ok) {
      throw new IcalFetchError(`HTTP ${res.status}`, url)
    }
    return await res.text()
  } catch (err) {
    if (err instanceof IcalFetchError) throw err
    if (err instanceof Error && err.name === "AbortError") {
      throw new IcalFetchError("timeout (15s)", url)
    }
    const msg = err instanceof Error ? err.message : String(err)
    throw new IcalFetchError(msg, url)
  } finally {
    clearTimeout(timer)
  }
}

function toDate(value: unknown): Date | null {
  if (!value) return null
  if (value instanceof Date) return value
  if (typeof value === "string") {
    const d = new Date(value)
    return Number.isNaN(d.getTime()) ? null : d
  }
  return null
}

function stripText(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim()
    return trimmed.length === 0 ? null : trimmed
  }
  if (value && typeof value === "object" && "val" in value) {
    const inner = (value as { val?: unknown }).val
    if (typeof inner === "string") {
      const trimmed = inner.trim()
      return trimmed.length === 0 ? null : trimmed
    }
  }
  return null
}

export async function fetchIcal(url: string): Promise<RawIcalEvent[]> {
  let lastErr: unknown = null
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const text = await fetchText(url)
      const parsed = ical.sync.parseICS(text)
      const events: RawIcalEvent[] = []
      for (const key of Object.keys(parsed)) {
        const entry = parsed[key] as ical.VEvent | undefined
        if (!entry || entry.type !== "VEVENT") continue

        const summary = stripText(entry.summary)
        if (summary && BLOCKING_SUMMARY.test(summary)) continue

        const checkIn = toDate(entry.start)
        const checkOut = toDate(entry.end)
        if (!checkIn || !checkOut) continue

        const uid = typeof entry.uid === "string" ? entry.uid : key
        const description = stripText(entry.description)
        const lastModified = toDate(entry.lastmodified ?? entry.dtstamp)

        const icalStatus =
          typeof entry.status === "string" ? entry.status.toUpperCase() : ""
        const status: RawIcalEvent["status"] =
          icalStatus === "CANCELLED" ? "CANCELLED" : "CONFIRMED"

        events.push({
          uid,
          summary,
          description,
          checkIn,
          checkOut,
          status,
          lastModified,
        })
      }
      return events
    } catch (err) {
      lastErr = err
      if (attempt < MAX_RETRIES) {
        const delay = RETRY_BACKOFF_MS[attempt] ?? 5_000
        await new Promise((r) => setTimeout(r, delay))
      }
    }
  }
  if (lastErr instanceof IcalFetchError) throw lastErr
  throw new IcalFetchError(
    lastErr instanceof Error ? lastErr.message : String(lastErr),
    url,
  )
}
