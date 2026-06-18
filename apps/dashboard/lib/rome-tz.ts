const ROME_DATE_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Rome",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

const ROME_HOUR_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  hour12: false,
})

const ROME_DAY_LABEL_FMT = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  weekday: "long",
  day: "numeric",
  month: "long",
})

const ROME_TIME_FMT = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
})

/** Calendar date in Rome as YYYY-MM-DD for the given UTC instant. */
export function romeDateString(date: Date): string {
  return ROME_DATE_FMT.format(date)
}

/**
 * UTC Date that corresponds to 00:00 Europe/Rome on the given Rome calendar date.
 * Handles DST by reading what hour Rome sees at the guessed UTC instant and
 * subtracting it to land on midnight Rome.
 */
export function romeMidnightUtc(y: number, m: number, d: number): Date {
  const guess = new Date(Date.UTC(y, m - 1, d, 0, 0, 0))
  const hourStr =
    ROME_HOUR_FMT.formatToParts(guess).find((p) => p.type === "hour")?.value ?? "0"
  let hour = Number(hourStr)
  if (hour >= 24) hour -= 24
  return new Date(guess.getTime() - hour * 60 * 60 * 1000)
}

/** [start, end) window covering the next Rome calendar day from `now`. */
export function tomorrowRomeWindow(now: Date = new Date()): {
  start: Date
  end: Date
  dateLabel: string
} {
  const [y, m, d] = romeDateString(now).split("-").map(Number)
  const start = romeMidnightUtc(y, m, d + 1)
  const end = romeMidnightUtc(y, m, d + 2)
  return { start, end, dateLabel: ROME_DAY_LABEL_FMT.format(start) }
}

/**
 * Build a UTC Date for HH:MM on the same Rome calendar day as `baseDate`.
 * Useful when editing the time-of-day of an existing cleaning.
 */
export function romeDateAtTime(baseDate: Date, hh: number, mm: number): Date {
  const [y, m, d] = romeDateString(baseDate).split("-").map(Number)
  return new Date(romeMidnightUtc(y, m, d).getTime() + (hh * 60 + mm) * 60 * 1000)
}

/** "HH:MM" in Europe/Rome for the given UTC instant, or empty string for null. */
export function romeTimeHHMM(date: Date | null): string {
  if (!date) return ""
  return ROME_TIME_FMT.format(date)
}
