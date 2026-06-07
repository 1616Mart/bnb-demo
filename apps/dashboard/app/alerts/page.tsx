import { ChevronDown } from "lucide-react"

import { AcknowledgeAlertButton } from "@/components/acknowledge-alert-button"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { prisma } from "@/lib/prisma"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"

const TYPE_LABEL: Record<string, string> = {
  LINEN_ANOMALY: "Biancheria anomala",
  STOCK_LOW: "Stock basso",
  DELIVERY_SKIPPED: "Consegna saltata",
  DELIVERY_PROBLEM: "Problema consegna",
  CLEANING_OVERDUE: "Pulizia in ritardo",
  SYSTEM: "Sistema",
}

const SEVERITY_BADGE: Record<
  string,
  { label: string; variant: "info" | "warning" | "error" }
> = {
  INFO: { label: "Info", variant: "info" },
  WARNING: { label: "Warning", variant: "warning" },
  ERROR: { label: "Error", variant: "error" },
}

function timeAgo(d: Date): string {
  const ms = Date.now() - d.getTime()
  const min = Math.floor(ms / 60_000)
  if (min < 1) return "ora"
  if (min < 60) return `${min} min fa`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h fa`
  const day = Math.floor(hr / 24)
  return `${day}g fa`
}

const DATE_FORMATTER = new Intl.DateTimeFormat("it-IT", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
})

export default async function AlertsPage() {
  const since = new Date()
  since.setDate(since.getDate() - 30)

  const alerts = await prisma.alert.findMany({
    where: { createdAt: { gte: since } },
    orderBy: [{ acknowledged: "asc" }, { createdAt: "desc" }],
  })

  const active = alerts.filter((a: typeof alerts[number]) => !a.acknowledged)
  const resolved = alerts.filter((a: typeof alerts[number]) => a.acknowledged)

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <header className="space-y-1">
        <h1 className="page-title">Alert</h1>
        <p className="text-sm text-muted-foreground">
          {active.length} attiv{active.length === 1 ? "o" : "i"} ·{" "}
          {resolved.length} risolt{resolved.length === 1 ? "o" : "i"} (ultimi 30
          giorni)
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <SelectStub label="Tutti gli stati" />
        <SelectStub label="Tutti i tipi" />
        <SelectStub label="Tutte le severity" />
      </div>

      <Section
        title="Attivi"
        alerts={active}
        empty="🎉 Nessun alert attivo."
        showButton
      />

      {resolved.length > 0 ? (
        <Section
          title="Risolti"
          alerts={resolved}
          empty="Nessun alert risolto nello storico."
          muted
        />
      ) : null}
    </div>
  )
}

type AlertRow = {
  id: string
  type: string
  severity: string
  title: string
  message: string
  acknowledged: boolean
  acknowledgedAt: Date | null
  acknowledgedBy: string | null
  createdAt: Date
}

function Section({
  title,
  alerts,
  empty,
  showButton,
  muted,
}: {
  title: string
  alerts: AlertRow[]
  empty: string
  showButton?: boolean
  muted?: boolean
}) {
  if (alerts.length === 0) {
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
      <div className="space-y-3">
        {alerts.map((a) => {
          const sev = SEVERITY_BADGE[a.severity] ?? SEVERITY_BADGE.INFO
          return (
            <Card
              key={a.id}
              className={cn(muted && "opacity-70")}
            >
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>{a.title}</CardTitle>
                      <Badge variant={sev.variant}>{sev.label}</Badge>
                      <Badge variant="neutral">
                        {TYPE_LABEL[a.type] ?? a.type}
                      </Badge>
                    </div>
                    <CardDescription>
                      {timeAgo(a.createdAt)} ·{" "}
                      {DATE_FORMATTER.format(a.createdAt)}
                      {a.acknowledgedAt
                        ? ` · risolto da ${a.acknowledgedBy ?? "?"}`
                        : ""}
                    </CardDescription>
                  </div>
                  {showButton ? (
                    <AcknowledgeAlertButton alertId={a.id} />
                  ) : (
                    <Badge variant="success">Risolto</Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-line text-sm text-foreground">
                  {a.message}
                </p>
              </CardContent>
            </Card>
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
