import Link from "next/link"
import { ChevronDown } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { prisma } from "@/lib/prisma"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"

const DATE_FORMATTER = new Intl.DateTimeFormat("it-IT", {
  day: "2-digit",
  month: "short",
  year: "numeric",
})

const DATE_SHORT = new Intl.DateTimeFormat("it-IT", {
  weekday: "short",
  day: "2-digit",
  month: "short",
})

function formatDate(d: Date): string {
  return DATE_FORMATTER.format(d)
}

function formatDayLabel(d: Date): string {
  return DATE_SHORT.format(d)
}

const DELIVERY_STATUS_LABEL: Record<
  string,
  { label: string; variant: "success" | "warning" | "neutral" | "error" }
> = {
  SCHEDULED: { label: "Programmata", variant: "neutral" },
  DELIVERED: { label: "Consegnata", variant: "success" },
  SKIPPED: { label: "Saltata", variant: "warning" },
  PROBLEM: { label: "Problema", variant: "error" },
}

function startOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

export default async function DeliveriesPage() {
  const since = new Date()
  since.setDate(since.getDate() - 14)

  const deliveries = await prisma.delivery.findMany({
    where: { scheduledFor: { gte: since } },
    orderBy: { scheduledFor: "asc" },
    include: {
      apartment: {
        select: {
          id: true,
          name: true,
          zone: { select: { name: true } },
        },
      },
      warehouse: { select: { id: true, name: true } },
    },
  })

  const today = startOfDay(new Date())
  const future = deliveries.filter((d) => d.scheduledFor >= today)
  const past = deliveries.filter((d) => d.scheduledFor < today)

  // Group by day key
  const groupByDay = (list: typeof deliveries) => {
    const map = new Map<string, typeof deliveries>()
    for (const d of list) {
      const key = startOfDay(d.scheduledFor).toISOString()
      const arr = map.get(key) ?? []
      arr.push(d)
      map.set(key, arr)
    }
    return map
  }

  const futureGroups = groupByDay(future)
  const pastGroups = groupByDay(past)

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <header className="space-y-1">
        <h1 className="page-title">Consegne</h1>
        <p className="text-sm text-muted-foreground">
          {future.length} in arrivo · {past.length} archiviate (ultimi 14 giorni)
        </p>
      </header>

      {/* Filters placeholder */}
      <div className="flex flex-wrap items-center gap-3">
        <SelectStub label="Tutte le date" />
        <SelectStub label="Tutti gli stati" />
        <SelectStub label="Tutti i magazzinieri" />
      </div>

      <Section
        title="Prossime consegne"
        groups={futureGroups}
        empty="Nessuna consegna programmata. Il cron alle 16:00 genera quelle del giorno successivo."
      />

      {past.length > 0 ? (
        <Section
          title="Storico ultimi 14 giorni"
          groups={pastGroups}
          empty="Nessuna consegna nello storico recente."
          muted
        />
      ) : null}
    </div>
  )
}

function Section({
  title,
  groups,
  empty,
  muted,
}: {
  title: string
  groups: Map<string, Array<{
    id: string
    scheduledFor: Date
    status: string
    notes: string | null
    apartment: { id: string; name: string; zone: { name: string } | null }
    warehouse: { id: string; name: string } | null
  }>>
  empty: string
  muted?: boolean
}) {
  const keys = Array.from(groups.keys()).sort()
  if (keys.length === 0) {
    return (
      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <div className="rounded-xl border border-dashed border-border bg-card-muted p-8 text-center text-sm text-muted-foreground">
          {empty}
        </div>
      </section>
    )
  }
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <div className="space-y-4">
        {keys.map((key) => {
          const items = groups.get(key)!
          const date = new Date(key)
          return (
            <div
              key={key}
              className="overflow-hidden rounded-xl border border-border bg-card shadow-sm"
            >
              <div className="border-b border-border bg-card-muted px-6 py-3">
                <div className="text-sm font-semibold">
                  {formatDate(date)}
                </div>
                <div className="text-xs text-muted-foreground">
                  {formatDayLabel(date)} · {items.length} consegn
                  {items.length === 1 ? "a" : "e"}
                </div>
              </div>
              <Table>
                <TableHeader>
                  <TableRow className="bg-card-muted hover:bg-card-muted">
                    <TableHead className="px-6">Appartamento</TableHead>
                    <TableHead>Zona</TableHead>
                    <TableHead>Stato</TableHead>
                    <TableHead>Magazziniere</TableHead>
                    <TableHead className="px-6">Note</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((d) => {
                    const meta = DELIVERY_STATUS_LABEL[d.status] ?? {
                      label: d.status,
                      variant: "neutral" as const,
                    }
                    return (
                      <TableRow
                        key={d.id}
                        className={cn(
                          "border-border",
                          muted && "text-muted-foreground",
                        )}
                      >
                        <TableCell className="px-6 font-medium">
                          <Link
                            href={`/apartments/${d.apartment.id}`}
                            className="hover:underline"
                          >
                            {d.apartment.name}
                          </Link>
                        </TableCell>
                        <TableCell>
                          {d.apartment.zone ? (
                            <Badge variant="info">{d.apartment.zone.name}</Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              —
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={meta.variant}>{meta.label}</Badge>
                        </TableCell>
                        <TableCell>
                          {d.warehouse ? (
                            d.warehouse.name
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              —
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="px-6 text-muted-foreground">
                          {d.notes ?? "—"}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function SelectStub({ label }: { label: string }) {
  return (
    <div className="relative">
      <select
        className="h-9 appearance-none rounded-lg border border-border bg-card pl-3 pr-9 text-sm disabled:opacity-60"
        disabled
        defaultValue=""
      >
        <option value="">{label}</option>
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  )
}
