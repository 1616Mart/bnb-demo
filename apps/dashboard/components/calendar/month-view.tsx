"use client"

import { useMemo } from "react"

import { Card } from "@/components/ui/card"
import {
  deserialize,
  diffDays,
  formatDateShort,
  getMonthGrid,
  isSameDay,
  lastNight,
  nights,
  sourceColor,
  startOfDay,
  type SerializedBooking,
} from "@/lib/calendar-utils"

const DAY_LABELS = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"] as const
import { cn } from "@/lib/utils"

const LANE_HEIGHT = 20
const LANE_GAP = 2
const HEADER_HEIGHT = 28
const MAX_LANES = 3 // segmenti visibili per settimana, oltre va in "+ N"

type Booking = ReturnType<typeof deserialize>

type WeekSegment = {
  booking: Booking
  startCol: number // 0-6
  endCol: number // 0-6
  clippedStart: boolean
  clippedEnd: boolean
  lane: number
}

type Props = {
  bookings: SerializedBooking[]
  currentMonth: Date
}

function buildSegments(week: Date[], bookings: Booking[]): WeekSegment[] {
  const weekStart = startOfDay(week[0])
  const weekEnd = startOfDay(week[6])

  const raw = bookings
    .map((b) => {
      const last = lastNight(b.checkOut)
      const ci = startOfDay(b.checkIn)
      if (last < weekStart || ci > weekEnd) return null
      const clippedStart = ci < weekStart
      const clippedEnd = last > weekEnd
      const effStart = clippedStart ? weekStart : ci
      const effEnd = clippedEnd ? weekEnd : last
      const startCol = diffDays(weekStart, effStart)
      const endCol = diffDays(weekStart, effEnd)
      return { booking: b, startCol, endCol, clippedStart, clippedEnd }
    })
    .filter((s): s is Omit<WeekSegment, "lane"> => s != null)
    .sort((a, b) => {
      if (a.startCol !== b.startCol) return a.startCol - b.startCol
      return b.endCol - b.startCol - (a.endCol - a.startCol) // più lunghi prima
    })

  const laneEnds: number[] = []
  const out: WeekSegment[] = []
  for (const seg of raw) {
    let lane = laneEnds.findIndex((end) => end < seg.startCol)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(seg.endCol)
    } else {
      laneEnds[lane] = seg.endCol
    }
    out.push({ ...seg, lane })
  }
  return out
}

export function MonthView({ bookings, currentMonth }: Props) {
  const today = useMemo(() => startOfDay(new Date()), [])
  const weeks = useMemo(() => getMonthGrid(currentMonth), [currentMonth])
  const month = currentMonth.getMonth()

  const deserialized = useMemo(
    () =>
      bookings
        .map(deserialize)
        .filter((b) => b.status !== "CANCELLED"),
    [bookings],
  )

  const allSegments = useMemo(
    () => weeks.map((w) => buildSegments(w, deserialized)),
    [weeks, deserialized],
  )

  // Considera solo le settimane che hanno almeno un giorno del mese
  const visibleWeeks = weeks.filter((w) => w.some((d) => d.getMonth() === month))
  const visibleSegments = allSegments.slice(0, visibleWeeks.length)

  const monthHasBookings = visibleSegments.some((segs) => segs.length > 0)

  if (!monthHasBookings) {
    return (
      <Card className="p-12 text-center text-sm text-muted-foreground">
        Nessuna prenotazione nel mese selezionato per i filtri scelti.
      </Card>
    )
  }

  return (
    <Card className="overflow-hidden">
      {/* Header giorni della settimana */}
      <div className="grid grid-cols-7 border-b border-border bg-card-muted">
        {DAY_LABELS.map((label) => (
          <div
            key={label}
            className="border-r border-border px-2 py-2 text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground last:border-r-0"
          >
            {label}
          </div>
        ))}
      </div>

      {/* Weeks */}
      {visibleWeeks.map((week, wi) => {
        const segments = visibleSegments[wi]
        const visibleLanes = segments.filter((s) => s.lane < MAX_LANES)
        const overflowByCol = new Map<number, number>()
        for (const s of segments) {
          if (s.lane < MAX_LANES) continue
          for (let c = s.startCol; c <= s.endCol; c++) {
            overflowByCol.set(c, (overflowByCol.get(c) ?? 0) + 1)
          }
        }

        const rowHeight =
          HEADER_HEIGHT +
          MAX_LANES * (LANE_HEIGHT + LANE_GAP) +
          (overflowByCol.size > 0 ? 18 : 0) +
          8

        return (
          <div
            key={wi}
            className="relative grid grid-cols-7 border-b border-border last:border-b-0"
            style={{ minHeight: rowHeight }}
          >
            {week.map((day, di) => {
              const inMonth = day.getMonth() === month
              const isToday = isSameDay(day, today)
              const overflow = overflowByCol.get(di) ?? 0
              return (
                <div
                  key={di}
                  className={cn(
                    "relative border-r border-border last:border-r-0",
                    !inMonth && "bg-muted/40",
                  )}
                >
                  <div className="flex items-center justify-end px-2 pt-1">
                    <span
                      className={cn(
                        "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold",
                        isToday && "bg-brand-red text-white",
                        !inMonth && "text-muted-foreground",
                      )}
                    >
                      {day.getDate()}
                    </span>
                  </div>
                  {overflow > 0 ? (
                    <div
                      className="absolute right-1 left-1 truncate text-[10px] font-medium text-muted-foreground"
                      style={{
                        top:
                          HEADER_HEIGHT + MAX_LANES * (LANE_HEIGHT + LANE_GAP),
                      }}
                    >
                      + {overflow} altre
                    </div>
                  ) : null}
                </div>
              )
            })}
            {/* Booking bars */}
            {visibleLanes.map((seg) => {
              const col = sourceColor(seg.booking.source)
              const guest = seg.booking.rawSummary ?? "Prenotazione"
              const left = (seg.startCol / 7) * 100
              const widthPct = ((seg.endCol - seg.startCol + 1) / 7) * 100
              const top = HEADER_HEIGHT + seg.lane * (LANE_HEIGHT + LANE_GAP)
              return (
                <div
                  key={seg.booking.id + "-" + wi}
                  className={cn(
                    "absolute flex items-center overflow-hidden px-2 text-[11px] font-medium shadow-sm",
                    seg.clippedStart ? "rounded-l-none" : "rounded-l-md",
                    seg.clippedEnd ? "rounded-r-none" : "rounded-r-md",
                  )}
                  style={{
                    top,
                    height: LANE_HEIGHT,
                    left: `calc(${left}% + 2px)`,
                    width: `calc(${widthPct}% - 4px)`,
                    backgroundColor: col.bg,
                    color: col.text,
                  }}
                  title={[
                    guest,
                    `${formatDateShort(seg.booking.checkIn)} → ${formatDateShort(seg.booking.checkOut)}`,
                    `${nights(seg.booking.checkIn, seg.booking.checkOut)} notti · ${col.label}`,
                    `${seg.booking.apartmentName}`,
                    seg.booking.numGuests && seg.booking.numGuests > 0
                      ? `${seg.booking.numGuests} ospiti`
                      : null,
                  ]
                    .filter(Boolean)
                    .join("\n")}
                >
                  <span className="truncate">{guest}</span>
                  {seg.booking.numGuests && seg.booking.numGuests > 0 ? (
                    <span className="ml-1 shrink-0 opacity-80">
                      ({seg.booking.numGuests})
                    </span>
                  ) : null}
                </div>
              )
            })}
          </div>
        )
      })}
    </Card>
  )
}
