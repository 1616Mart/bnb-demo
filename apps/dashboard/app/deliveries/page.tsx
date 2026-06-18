import Link from "next/link"
import { Archive } from "lucide-react"

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { prisma } from "@/lib/prisma"
import {
  romeDateString,
  romeMidnightUtc,
  romeTimeHHMM,
} from "@/lib/rome-tz"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"

const DAY_LABEL_FMT = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  weekday: "long",
  day: "numeric",
  month: "long",
})

const DELIVERY_STATUS_LABEL: Record<
  string,
  { label: string; variant: "success" | "warning" | "neutral" | "error" }
> = {
  SCHEDULED: { label: "Programmata", variant: "neutral" },
  DELIVERED: { label: "Consegnata", variant: "success" },
  SKIPPED: { label: "Saltata", variant: "warning" },
  PROBLEM: { label: "Problema", variant: "error" },
}

const DAYS_AHEAD = 7

export default async function DeliveriesPage() {
  const now = new Date()
  const [y, m, d] = romeDateString(now).split("-").map(Number)
  const start = romeMidnightUtc(y, m, d)
  const end = romeMidnightUtc(y, m, d + DAYS_AHEAD)

  const deliveries = await prisma.delivery.findMany({
    where: { scheduledFor: { gte: start, lt: end } },
    orderBy: { scheduledFor: "asc" },
    include: {
      apartment: {
        select: {
          id: true,
          name: true,
          zone: { select: { name: true } },
        },
      },
      courier: { select: { id: true, name: true } },
    },
  })

  // Build 7 buckets keyed by Rome-midnight UTC instant of each day.
  const buckets: Array<{
    key: string
    date: Date
    label: string
    items: typeof deliveries
  }> = []
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const dayStart = romeMidnightUtc(y, m, d + i)
    const nextDayStart = romeMidnightUtc(y, m, d + i + 1)
    const items = deliveries.filter(
      (dlv) => dlv.scheduledFor >= dayStart && dlv.scheduledFor < nextDayStart,
    )
    const baseLabel = DAY_LABEL_FMT.format(dayStart)
    let label = baseLabel
    if (i === 0) label = `${baseLabel} (oggi)`
    else if (i === 1) label = `${baseLabel} (domani)`
    buckets.push({ key: `day-${i}`, date: dayStart, label, items })
  }

  const totalUpcoming = deliveries.length

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="page-title">Consegne prossimi {DAYS_AHEAD} giorni</h1>
          <p className="text-sm text-muted-foreground">
            {totalUpcoming} consegn{totalUpcoming === 1 ? "a" : "e"} in
            programma fino a {DAY_LABEL_FMT.format(buckets[DAYS_AHEAD - 1].date)}
          </p>
        </div>
        <Link
          href="/deliveries/history"
          className={cn(buttonVariants({ variant: "outline" }))}
        >
          <Archive className="size-4" />
          Storico
        </Link>
      </header>

      {totalUpcoming === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card-muted p-12 text-center text-sm text-muted-foreground">
          Nessuna consegna programmata nei prossimi {DAYS_AHEAD} giorni. Il
          cron alle 16:00 genera quelle del giorno successivo.
        </div>
      ) : (
        <Accordion defaultValue={["day-0"]} className="space-y-3">
          {buckets.map((bucket) => (
            <AccordionItem
              key={bucket.key}
              value={bucket.key}
              className="overflow-hidden rounded-xl border border-border bg-card shadow-sm"
            >
              <AccordionTrigger className="px-6 py-3 hover:no-underline">
                <div className="flex flex-1 items-center gap-3 text-left">
                  <span className="text-base font-semibold capitalize">
                    {bucket.label}
                  </span>
                  <Badge variant="neutral" className="ml-auto mr-2">
                    {bucket.items.length} consegn
                    {bucket.items.length === 1 ? "a" : "e"}
                  </Badge>
                </div>
              </AccordionTrigger>
              <AccordionContent className="!pt-0 !pb-0">
                <DeliveryDayBody items={bucket.items} />
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </div>
  )
}

function DeliveryDayBody({
  items,
}: {
  items: Array<{
    id: string
    scheduledFor: Date
    status: string
    apartment: { id: string; name: string; zone: { name: string } | null }
    courier: { id: string; name: string } | null
  }>
}) {
  if (items.length === 0) {
    return (
      <div className="px-6 py-4 text-sm text-muted-foreground">
        Nessuna consegna in questo giorno.
      </div>
    )
  }
  return (
    <ul className="divide-y divide-border">
      {items.map((d) => {
        const meta = DELIVERY_STATUS_LABEL[d.status] ?? {
          label: d.status,
          variant: "neutral" as const,
        }
        return (
          <li
            key={d.id}
            className="flex flex-wrap items-center gap-3 px-6 py-3 text-sm"
          >
            <span className="w-14 shrink-0 font-mono text-xs text-muted-foreground">
              {romeTimeHHMM(d.scheduledFor)}
            </span>
            <div className="min-w-0 flex-1">
              <Link
                href={`/apartments/${d.apartment.id}`}
                className="font-medium hover:underline"
              >
                {d.apartment.name}
              </Link>
              {d.apartment.zone ? (
                <span className="ml-2 text-xs text-muted-foreground">
                  · {d.apartment.zone.name}
                </span>
              ) : null}
            </div>
            <span className="shrink-0 text-xs">
              {d.courier ? (
                <span className="text-foreground">🚚 {d.courier.name}</span>
              ) : (
                <span className="text-muted-foreground">Non assegnato</span>
              )}
            </span>
            <Badge variant={meta.variant}>{meta.label}</Badge>
          </li>
        )
      })}
    </ul>
  )
}
