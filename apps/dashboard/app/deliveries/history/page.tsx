import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { DeliveryStatus } from "@prisma/client"

import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { prisma } from "@/lib/prisma"
import { romeDateString, romeMidnightUtc, romeTimeHHMM } from "@/lib/rome-tz"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"

const DATE_FMT = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  weekday: "short",
  day: "2-digit",
  month: "short",
  year: "numeric",
})

const DELIVERY_STATUS_LABEL: Record<
  DeliveryStatus,
  { label: string; variant: "success" | "warning" | "neutral" | "error" }
> = {
  SCHEDULED: { label: "Programmata", variant: "neutral" },
  DELIVERED: { label: "Consegnata", variant: "success" },
  SKIPPED: { label: "Saltata", variant: "warning" },
  PROBLEM: { label: "Problema", variant: "error" },
}

const FILTERABLE_STATUSES: DeliveryStatus[] = [
  DeliveryStatus.DELIVERED,
  DeliveryStatus.SKIPPED,
  DeliveryStatus.PROBLEM,
]

const HISTORY_LIMIT = 200

function parseStatus(raw: string | undefined): DeliveryStatus | null {
  if (!raw) return null
  if ((FILTERABLE_STATUSES as string[]).includes(raw)) {
    return raw as DeliveryStatus
  }
  return null
}

export default async function DeliveriesHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>
}) {
  const { status: statusParam } = await searchParams
  const status = parseStatus(statusParam)

  const now = new Date()
  const [y, m, d] = romeDateString(now).split("-").map(Number)
  const todayStart = romeMidnightUtc(y, m, d)

  const deliveries = await prisma.delivery.findMany({
    where: {
      scheduledFor: { lt: todayStart },
      ...(status ? { status } : {}),
    },
    orderBy: { scheduledFor: "desc" },
    take: HISTORY_LIMIT,
    include: {
      apartment: {
        select: { id: true, name: true, zone: { select: { name: true } } },
      },
      courier: { select: { id: true, name: true } },
    },
  })

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <Link
        href="/deliveries"
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-3")}
      >
        <ArrowLeft className="size-4" />
        Torna a Consegne
      </Link>

      <header className="space-y-1">
        <h1 className="page-title">Storico consegne</h1>
        <p className="text-sm text-muted-foreground">
          Ultime {HISTORY_LIMIT} consegne con data antecedente a oggi
          {status ? ` · stato: ${DELIVERY_STATUS_LABEL[status].label}` : ""}
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Filtra per stato:</span>
        <FilterChip href="/deliveries/history" active={status === null}>
          Tutti
        </FilterChip>
        {FILTERABLE_STATUSES.map((s) => (
          <FilterChip
            key={s}
            href={`/deliveries/history?status=${s}`}
            active={status === s}
          >
            {DELIVERY_STATUS_LABEL[s].label}
          </FilterChip>
        ))}
      </div>

      {deliveries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card-muted p-12 text-center text-sm text-muted-foreground">
          Nessuna consegna nello storico per i filtri attuali.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <Table>
            <TableHeader>
              <TableRow className="bg-card-muted hover:bg-card-muted">
                <TableHead className="px-6">Data</TableHead>
                <TableHead>Ora</TableHead>
                <TableHead>Appartamento</TableHead>
                <TableHead>Zona</TableHead>
                <TableHead>Fattorino</TableHead>
                <TableHead>Stato</TableHead>
                <TableHead className="px-6">Note</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {deliveries.map((d) => {
                const meta = DELIVERY_STATUS_LABEL[d.status]
                return (
                  <TableRow key={d.id} className="border-border">
                    <TableCell className="px-6 font-medium capitalize">
                      {DATE_FMT.format(d.scheduledFor)}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {romeTimeHHMM(d.scheduledFor)}
                    </TableCell>
                    <TableCell>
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
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {d.courier?.name ?? "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={meta.variant}>{meta.label}</Badge>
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
      )}
    </div>
  )
}

function FilterChip({
  href,
  active,
  children,
}: {
  href: string
  active: boolean
  children: React.ReactNode
}) {
  return (
    <Link
      href={href}
      className={cn(
        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        active
          ? "border-brand-red bg-brand-red text-white"
          : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      {children}
    </Link>
  )
}
