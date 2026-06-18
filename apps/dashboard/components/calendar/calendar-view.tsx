"use client"

import { useMemo, useState } from "react"
import { CalendarDays, ChevronLeft, ChevronRight, LayoutList, List, Search } from "lucide-react"

import { ListView } from "@/components/calendar/list-view"
import { MonthView } from "@/components/calendar/month-view"
import { TimelineView } from "@/components/calendar/timeline-view"
import { buttonVariants } from "@/components/ui/button"
import {
  formatMonthLabel,
  SOURCE_COLOR,
  startOfMonth,
  type ApartmentOption,
  type SerializedBooking,
} from "@/lib/calendar-utils"
import { cn } from "@/lib/utils"

type ViewMode = "timeline" | "month" | "list"

type Props = {
  bookings: SerializedBooking[]
  apartments: ApartmentOption[]
}

const VIEWS: Array<{ value: ViewMode; label: string; icon: React.ReactNode }> = [
  { value: "month", label: "Mensile", icon: <CalendarDays className="size-4" /> },
  { value: "timeline", label: "Timeline", icon: <LayoutList className="size-4" /> },
  { value: "list", label: "Lista", icon: <List className="size-4" /> },
]

const SOURCE_OPTIONS = Object.entries(SOURCE_COLOR).map(([value, meta]) => ({
  value,
  label: meta.label,
}))

export function CalendarView({ bookings, apartments }: Props) {
  const [view, setView] = useState<ViewMode>("timeline")
  const [currentMonth, setCurrentMonth] = useState(() =>
    startOfMonth(new Date()),
  )
  const [apartmentId, setApartmentId] = useState<string>("all")
  const [source, setSource] = useState<string>("all")
  const [search, setSearch] = useState<string>("")

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return bookings.filter((b) => {
      if (apartmentId !== "all" && b.apartmentId !== apartmentId) return false
      if (source !== "all" && b.source.toUpperCase() !== source) return false
      if (needle && !b.apartmentName.toLowerCase().includes(needle)) return false
      return true
    })
  }, [bookings, apartmentId, source, search])

  function navigateMonth(delta: number) {
    setCurrentMonth((prev) => {
      const d = new Date(prev)
      d.setMonth(d.getMonth() + delta)
      return startOfMonth(d)
    })
  }

  function goToday() {
    setCurrentMonth(startOfMonth(new Date()))
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {/* View toggle */}
        <div className="inline-flex overflow-hidden rounded-lg border border-border">
          {VIEWS.map((v, i) => {
            const active = view === v.value
            return (
              <button
                key={v.value}
                type="button"
                onClick={() => setView(v.value)}
                className={cn(
                  "inline-flex items-center gap-2 px-3 py-2 text-sm font-medium transition-colors",
                  i > 0 && "border-l border-border",
                  active
                    ? "bg-brand-red text-white"
                    : "bg-card text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                {v.icon}
                {v.label}
              </button>
            )
          })}
        </div>

        {/* Month navigation — solo per vista Mensile (timeline ha scroll infinito) */}
        {view === "month" ? (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => navigateMonth(-1)}
              className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }))}
              aria-label="Mese precedente"
            >
              <ChevronLeft className="size-4" />
            </button>
            <div className="min-w-[160px] px-2 text-center text-sm font-semibold capitalize">
              {formatMonthLabel(currentMonth)}
            </div>
            <button
              type="button"
              onClick={() => navigateMonth(1)}
              className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }))}
              aria-label="Mese successivo"
            >
              <ChevronRight className="size-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "ml-2",
              )}
            >
              Oggi
            </button>
          </div>
        ) : null}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {/* Apartment search */}
          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cerca appartamento..."
              className="h-9 w-full rounded-lg border border-border bg-card pl-8 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          {/* Apartment filter */}
          <select
            value={apartmentId}
            onChange={(e) => setApartmentId(e.target.value)}
            className="h-9 rounded-lg border border-border bg-card px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="all">Tutti gli appartamenti</option>
            {apartments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>

          {/* Source filter */}
          <select
            value={source}
            onChange={(e) => setSource(e.target.value)}
            className="h-9 rounded-lg border border-border bg-card px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="all">Tutte le source</option>
            {SOURCE_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Source legend (timeline + month) */}
      {view !== "list" ? (
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          {SOURCE_OPTIONS.map((s) => {
            const col = SOURCE_COLOR[s.value]
            return (
              <span key={s.value} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block size-3 rounded-sm"
                  style={{ backgroundColor: col?.bg }}
                />
                {s.label}
              </span>
            )
          })}
        </div>
      ) : null}

      {view === "timeline" ? (
        <TimelineView
          apartmentFilter={apartmentId}
          sourceFilter={source}
          search={search}
        />
      ) : null}
      {view === "month" ? (
        <MonthView bookings={filtered} currentMonth={currentMonth} />
      ) : null}
      {view === "list" ? <ListView bookings={filtered} /> : null}
    </div>
  )
}
