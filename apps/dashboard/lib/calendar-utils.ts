export type SerializedBooking = {
  id: string
  apartmentId: string
  apartmentName: string
  checkIn: string
  checkOut: string
  source: string
  status: string
  rawSummary: string | null
  numGuests: number | null
}

export type ApartmentOption = {
  id: string
  name: string
}

export const SOURCE_COLOR: Record<string, { bg: string; text: string; label: string }> = {
  AIRBNB: { bg: "#E63946", text: "#FFFFFF", label: "Airbnb" },
  BOOKING: { bg: "#1E40AF", text: "#FFFFFF", label: "Booking.com" },
  GUESTY: { bg: "#3498DB", text: "#FFFFFF", label: "Guesty" },
  KROSSBOOKING: { bg: "#0F766E", text: "#FFFFFF", label: "Krossbooking" },
  LODGIFY: { bg: "#B7950B", text: "#FFFFFF", label: "Lodgify" },
  ALTRO: { bg: "#6B7280", text: "#FFFFFF", label: "Altro" },
}

export const DEFAULT_SOURCE_COLOR = { bg: "#6B7280", text: "#FFFFFF", label: "Altro" }

export function sourceColor(source: string) {
  return SOURCE_COLOR[source.toUpperCase()] ?? DEFAULT_SOURCE_COLOR
}

export function startOfDay(date: Date): Date {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

export function addDays(date: Date, n: number): Date {
  const d = new Date(date)
  d.setDate(d.getDate() + n)
  return d
}

export function diffDays(a: Date, b: Date): number {
  const ms = startOfDay(b).getTime() - startOfDay(a).getTime()
  return Math.round(ms / (1000 * 60 * 60 * 24))
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function isWeekend(date: Date): boolean {
  const d = date.getDay()
  return d === 0 || d === 6
}

export function dayOfWeekMondayFirst(date: Date): number {
  return (date.getDay() + 6) % 7
}

export const DAY_LETTERS_IT = ["L", "M", "M", "G", "V", "S", "D"] as const

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

export function endOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0)
}

export function getDaysInMonth(monthStart: Date): Date[] {
  const last = endOfMonth(monthStart).getDate()
  const year = monthStart.getFullYear()
  const month = monthStart.getMonth()
  const out: Date[] = []
  for (let d = 1; d <= last; d++) out.push(new Date(year, month, d))
  return out
}

/** 6 settimane × 7 giorni che includono il mese corrente (Mon-first). */
export function getMonthGrid(monthStart: Date): Date[][] {
  const first = startOfMonth(monthStart)
  const offset = dayOfWeekMondayFirst(first)
  const gridStart = addDays(first, -offset)
  const weeks: Date[][] = []
  for (let w = 0; w < 6; w++) {
    const week: Date[] = []
    for (let d = 0; d < 7; d++) week.push(addDays(gridStart, w * 7 + d))
    weeks.push(week)
  }
  return weeks
}

export function nights(checkIn: Date, checkOut: Date): number {
  return Math.max(1, diffDays(checkIn, checkOut))
}

/** L'ultimo giorno-notte del booking (checkOut - 1). */
export function lastNight(checkOut: Date): Date {
  return addDays(startOfDay(checkOut), -1)
}

/**
 * Per la timeline mensile: torna la posizione della barra dentro la
 * griglia 0-based dei giorni del mese, oppure null se non è visibile.
 */
export function getBookingMonthPosition(
  booking: { checkIn: Date; checkOut: Date },
  monthStart: Date,
): { startCol: number; endCol: number; clippedStart: boolean; clippedEnd: boolean } | null {
  const ci = startOfDay(booking.checkIn)
  const last = lastNight(booking.checkOut)
  const mStart = startOfMonth(monthStart)
  const mEnd = endOfMonth(monthStart)
  if (last < mStart || ci > mEnd) return null
  const clippedStart = ci < mStart
  const clippedEnd = last > mEnd
  const effectiveStart = clippedStart ? mStart : ci
  const effectiveEnd = clippedEnd ? mEnd : last
  return {
    startCol: diffDays(mStart, effectiveStart),
    endCol: diffDays(mStart, effectiveEnd),
    clippedStart,
    clippedEnd,
  }
}

const MONTH_LABEL = new Intl.DateTimeFormat("it-IT", {
  month: "long",
  year: "numeric",
})

export function formatMonthLabel(date: Date): string {
  return MONTH_LABEL.format(date)
}

const DATE_SHORT = new Intl.DateTimeFormat("it-IT", {
  day: "2-digit",
  month: "short",
  year: "numeric",
})

export function formatDateShort(date: Date): string {
  return DATE_SHORT.format(date)
}

export function deserialize(b: SerializedBooking): {
  id: string
  apartmentId: string
  apartmentName: string
  checkIn: Date
  checkOut: Date
  source: string
  status: string
  rawSummary: string | null
  numGuests: number | null
} {
  return {
    ...b,
    checkIn: new Date(b.checkIn),
    checkOut: new Date(b.checkOut),
  }
}
