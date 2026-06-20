"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { Loader2 } from "lucide-react"

import { Card } from "@/components/ui/card"
import {
  addDays,
  DAY_LETTERS_IT,
  dayOfWeekMondayFirst,
  diffDays,
  formatDateShort,
  formatMonthLabel,
  isSameDay,
  isWeekend,
  nights,
  sourceColor,
  startOfDay,
  type ApartmentOption,
  type SerializedBooking,
} from "@/lib/calendar-utils"
import { cn } from "@/lib/utils"

const DAY_W = 40
const APT_COL_W = 180
const ROW_H = 44
const INITIAL_DAYS = 60
const PAGE_DAYS = 60
const MAX_DAYS = 720 // safety cap (~2 anni)

type Props = {
  apartmentFilter: string
  sourceFilter: string
  search?: string
}

type ApiResponse = {
  bookings: SerializedBooking[]
  apartments: ApartmentOption[]
}

export function TimelineView({ apartmentFilter, sourceFilter, search }: Props) {
  const today = useMemo(() => startOfDay(new Date()), [])
  const [rangeEnd, setRangeEnd] = useState(() => addDays(today, INITIAL_DAYS))
  const [bookings, setBookings] = useState<SerializedBooking[]>([])
  const [apartments, setApartments] = useState<ApartmentOption[]>([])
  const [loading, setLoading] = useState(false)
  const [initialLoaded, setInitialLoaded] = useState(false)

  const scrollRef = useRef<HTMLDivElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const fetchingRef = useRef(false)
  const rangeEndRef = useRef(rangeEnd)

  useEffect(() => {
    rangeEndRef.current = rangeEnd
  }, [rangeEnd])

  // Reset + initial fetch quando cambiano i filtri (o al mount)
  useEffect(() => {
    let cancelled = false
    fetchingRef.current = true
    setLoading(true)
    setInitialLoaded(false)

    const initialEnd = addDays(today, INITIAL_DAYS)
    setRangeEnd(initialEnd)
    rangeEndRef.current = initialEnd

    const params = new URLSearchParams({
      from: today.toISOString(),
      to: initialEnd.toISOString(),
    })
    if (apartmentFilter !== "all") params.set("apartmentId", apartmentFilter)
    if (sourceFilter !== "all") params.set("source", sourceFilter)

    fetch(`/api/bookings?${params.toString()}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return (await res.json()) as ApiResponse
      })
      .then((data) => {
        if (cancelled) return
        setBookings(data.bookings)
        setApartments(data.apartments)
        if (scrollRef.current) scrollRef.current.scrollLeft = 0
      })
      .catch(() => {
        if (!cancelled) {
          setBookings([])
          setApartments([])
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
          setInitialLoaded(true)
          fetchingRef.current = false
        }
      })

    return () => {
      cancelled = true
    }
  }, [apartmentFilter, sourceFilter, today])

  // Infinite scroll forward
  useEffect(() => {
    if (!scrollRef.current || !sentinelRef.current) return

    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry?.isIntersecting) return
        if (fetchingRef.current) return

        const currentEnd = rangeEndRef.current
        const daysSoFar = diffDays(today, currentEnd)
        if (daysSoFar >= MAX_DAYS) return

        const newEnd = addDays(currentEnd, PAGE_DAYS)
        const fetchFrom = currentEnd
        fetchingRef.current = true
        setLoading(true)

        const params = new URLSearchParams({
          from: fetchFrom.toISOString(),
          to: newEnd.toISOString(),
        })
        if (apartmentFilter !== "all") params.set("apartmentId", apartmentFilter)
        if (sourceFilter !== "all") params.set("source", sourceFilter)

        fetch(`/api/bookings?${params.toString()}`, { cache: "no-store" })
          .then(async (res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            return (await res.json()) as ApiResponse
          })
          .then((data) => {
            setRangeEnd(newEnd)
            rangeEndRef.current = newEnd
            setBookings((prev) => {
              const m = new Map(prev.map((b) => [b.id, b]))
              for (const b of data.bookings) m.set(b.id, b)
              return Array.from(m.values())
            })
            setApartments((prev) => {
              const m = new Map(prev.map((a) => [a.id, a]))
              for (const a of data.apartments) m.set(a.id, a)
              return Array.from(m.values()).sort((a, b) =>
                a.name.localeCompare(b.name),
              )
            })
          })
          .catch(() => {
            // su errore estendiamo comunque il range per non bloccare l'utente
            setRangeEnd(newEnd)
            rangeEndRef.current = newEnd
          })
          .finally(() => {
            setLoading(false)
            fetchingRef.current = false
          })
      },
      {
        root: scrollRef.current,
        rootMargin: "0px 400px 0px 0px",
      },
    )

    obs.observe(sentinelRef.current)
    return () => obs.disconnect()
  }, [apartmentFilter, sourceFilter, today])

  // Days array from today to rangeEnd
  const days = useMemo(() => {
    const list: Date[] = []
    const total = diffDays(today, rangeEnd) + 1
    for (let i = 0; i < total; i++) list.push(addDays(today, i))
    return list
  }, [today, rangeEnd])

  // Group days by month for top header
  const monthGroups = useMemo(() => {
    const groups: { key: string; label: string; count: number }[] = []
    for (const d of days) {
      const key = `${d.getFullYear()}-${d.getMonth()}`
      const last = groups[groups.length - 1]
      if (last && last.key === key) {
        last.count += 1
      } else {
        groups.push({ key, label: formatMonthLabel(d), count: 1 })
      }
    }
    return groups
  }, [days])

  const bookingsByApt = useMemo(() => {
    const m = new Map<string, SerializedBooking[]>()
    for (const b of bookings) {
      const list = m.get(b.apartmentId) ?? []
      list.push(b)
      m.set(b.apartmentId, list)
    }
    return m
  }, [bookings])

  const visibleApartments = useMemo(() => {
    const needle = search?.trim().toLowerCase() ?? ""
    if (!needle) return apartments
    return apartments.filter((a) => a.name.toLowerCase().includes(needle))
  }, [apartments, search])

  const totalContentWidth = APT_COL_W + days.length * DAY_W
  const lastDay = days[days.length - 1]

  if (initialLoaded && visibleApartments.length === 0 && !loading) {
    return (
      <Card className="p-12 text-center text-sm text-muted-foreground">
        Nessuna prenotazione trovata per i filtri attuali.
      </Card>
    )
  }

  return (
    <Card className="overflow-hidden">
      <div ref={scrollRef} className="relative overflow-x-auto">
        <div style={{ minWidth: totalContentWidth }}>
          {/* Month header row */}
          <div className="flex h-7 border-b border-border bg-card-muted">
            <div
              className="sticky left-0 z-20 shrink-0 border-r border-border bg-card-muted"
              style={{ width: APT_COL_W }}
            />
            {monthGroups.map((g) => (
              <div
                key={g.key}
                className="shrink-0 border-r border-border px-2 py-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                style={{ width: g.count * DAY_W }}
              >
                <span className="capitalize">{g.label}</span>
              </div>
            ))}
          </div>

          {/* Day header row */}
          <div className="flex h-12 border-b border-border bg-card-muted">
            <div
              className="sticky left-0 z-20 flex shrink-0 items-center border-r border-border bg-card-muted px-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
              style={{ width: APT_COL_W }}
            >
              Appartamento
            </div>
            {days.map((day, i) => {
              const todayCol = isSameDay(day, today)
              return (
                <div
                  key={i}
                  className={cn(
                    "flex shrink-0 flex-col items-center justify-center border-r border-border text-xs",
                    isWeekend(day) && "bg-muted/50",
                    todayCol && "bg-brand-red/10",
                  )}
                  style={{ width: DAY_W }}
                >
                  <span
                    className={cn(
                      "text-sm font-semibold",
                      todayCol && "text-brand-red",
                    )}
                  >
                    {day.getDate()}
                  </span>
                  <span className="text-[10px] uppercase text-muted-foreground">
                    {DAY_LETTERS_IT[dayOfWeekMondayFirst(day)]}
                  </span>
                </div>
              )
            })}
          </div>

          {/* Body rows */}
          {visibleApartments.map((apt) => {
            const list = bookingsByApt.get(apt.id) ?? []
            return (
              <div
                key={apt.id}
                className="relative flex border-b border-border last:border-b-0"
                style={{ height: ROW_H }}
              >
                <Link
                  href={`/apartments/${apt.id}`}
                  className="sticky left-0 z-10 flex shrink-0 items-center border-r border-border bg-card px-4 text-sm font-medium hover:underline"
                  style={{ width: APT_COL_W }}
                  title={apt.name}
                >
                  <span className="truncate">{apt.name}</span>
                </Link>
                <div
                  className="relative flex"
                  style={{ width: days.length * DAY_W }}
                >
                  {days.map((day, i) => (
                    <div
                      key={i}
                      className={cn(
                        "shrink-0 border-r border-border",
                        isWeekend(day) && "bg-muted/30",
                        isSameDay(day, today) && "bg-brand-red/5",
                      )}
                      style={{ width: DAY_W }}
                    />
                  ))}
                  {list.map((b) => {
                    const ci = startOfDay(new Date(b.checkIn))
                    const co = startOfDay(new Date(b.checkOut))
                    if (co <= today) return null
                    if (ci > lastDay) return null
                    const startOffset = diffDays(today, ci)
                    const endOffset = diffDays(today, co)
                    const clippedStart = startOffset < 0
                    const clippedEnd = endOffset > days.length - 1
                    const fromCol = Math.max(0, startOffset)
                    const toCol = Math.min(days.length - 1, endOffset)
                    // Intersezione: card parte a metà del giorno check-in e termina a metà del giorno check-out
                    // Booking di 1 notte (es. ci=27, co=28): width = 1*DAY_W (metà 27 → metà 28)
                    // Bordi clipped (visible fuori range): partono/terminano a 0 o larghezza piena
                    const left = clippedStart ? 0 : fromCol * DAY_W + DAY_W / 2
                    const width = clippedEnd
                      ? (toCol - fromCol) * DAY_W + DAY_W / 2 + (clippedStart ? DAY_W / 2 : 0)
                      : (toCol - fromCol) * DAY_W - (clippedStart ? 0 : 0)
                    const col = sourceColor(b.source)
                    const guest = `${formatDateShort(new Date(b.checkIn))} → ${formatDateShort(new Date(b.checkOut))}`
                    return (
                      <div
                        key={b.id}
                        className={cn(
                          "absolute top-1.5 flex items-center overflow-hidden px-2 text-xs font-medium shadow-sm",
                          clippedStart ? "rounded-l-none" : "rounded-l-md",
                          clippedEnd ? "rounded-r-none" : "rounded-r-md",
                        )}
                        style={{
                          left,
                          width,
                          height: ROW_H - 12,
                          backgroundColor: col.bg,
                          color: col.text,
                        }}
                        title={[
                          guest,
                          `${formatDateShort(new Date(b.checkIn))} → ${formatDateShort(new Date(b.checkOut))}`,
                          `${nights(new Date(b.checkIn), new Date(b.checkOut))} notti · ${col.label}`,
                          b.numGuests && b.numGuests > 0
                            ? `${b.numGuests} ospiti`
                            : null,
                        ]
                          .filter(Boolean)
                          .join("\n")}
                      >
                        <span className="truncate">{guest}</span>
                        {b.numGuests && b.numGuests > 0 ? (
                          <span className="ml-1.5 shrink-0 text-[10px] opacity-80">
                            👤 {b.numGuests}
                          </span>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}

          {/* Loading footer / sentinel */}
          <div
            className="flex items-center justify-end gap-2 border-t border-border bg-card-muted px-4 py-2 text-xs text-muted-foreground"
            style={{ minHeight: 32 }}
          >
            {loading ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                Caricamento prossimo periodo…
              </>
            ) : (
              <span className="opacity-50">
                Scorri verso destra per caricare altri giorni
              </span>
            )}
            <div ref={sentinelRef} className="ml-4 size-1 shrink-0" />
          </div>
        </div>
      </div>
    </Card>
  )
}
