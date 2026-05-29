import Link from "next/link"
import { ChevronDown, MapPin } from "lucide-react"

import { CleanerCreateButton } from "@/components/cleaner-create-button"
import { CleanerRowActions } from "@/components/cleaner-row-actions"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { prisma } from "@/lib/prisma"
import { CLEANER_GROUP_LABELS } from "@/lib/schemas/cleaner"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"

function groupBadgeVariant(group: string | null): "info" | "neutral" {
  if (group === "CONTRATTI") return "info"
  return "neutral"
}

export default async function CleanersPage() {
  const [cleaners, zoneOptions] = await Promise.all([
    prisma.cleaner.findMany({
      orderBy: [{ active: "desc" }, { name: "asc" }],
      include: {
        zones: { include: { zone: true } },
      },
    }),
    prisma.zone.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ])

  const totalActive = cleaners.filter((c) => c.active).length
  const zoneCleanerCount = new Map<string, number>(
    zoneOptions.map((z) => [z.id, 0]),
  )
  for (const cleaner of cleaners) {
    if (!cleaner.active) continue
    for (const cz of cleaner.zones) {
      zoneCleanerCount.set(cz.zoneId, (zoneCleanerCount.get(cz.zoneId) ?? 0) + 1)
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="page-title">Cleaner</h1>
          <p className="text-sm text-muted-foreground">
            {totalActive} attiv{totalActive === 1 ? "o" : "i"} su{" "}
            {cleaners.length} total{cleaners.length === 1 ? "e" : "i"}
          </p>
        </div>
        <CleanerCreateButton zones={zoneOptions} />
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <select
            className="h-9 appearance-none rounded-lg border border-border bg-card pl-3 pr-9 text-sm disabled:opacity-60"
            disabled
            defaultValue=""
          >
            <option value="">Tutti i gruppi</option>
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        </div>
      </div>

      {cleaners.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card-muted p-12 text-center text-sm text-muted-foreground">
          Nessun cleaner trovato. Lancia il sync da Airtable.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <Table>
            <TableHeader>
              <TableRow className="bg-card-muted hover:bg-card-muted">
                <TableHead className="px-6">Nome</TableHead>
                <TableHead>Telefono</TableHead>
                <TableHead>Gruppo</TableHead>
                <TableHead>Zone coperte</TableHead>
                <TableHead>PIN</TableHead>
                <TableHead>Telegram</TableHead>
                <TableHead className="px-6 text-right">Azioni</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cleaners.map((cleaner) => (
                <TableRow key={cleaner.id} className="border-border">
                  <TableCell className="px-6">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/cleaners/${cleaner.id}`}
                        className="font-medium hover:underline"
                      >
                        {cleaner.name}
                      </Link>
                      {!cleaner.active ? (
                        <Badge variant="error">Archiviato</Badge>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {cleaner.phone ?? "—"}
                  </TableCell>
                  <TableCell>
                    {cleaner.cleanerGroup ? (
                      <Badge variant={groupBadgeVariant(cleaner.cleanerGroup)}>
                        {CLEANER_GROUP_LABELS[
                          cleaner.cleanerGroup as keyof typeof CLEANER_GROUP_LABELS
                        ] ?? cleaner.cleanerGroup}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {cleaner.zones.length === 0 ? (
                      <span className="text-xs text-muted-foreground">
                        nessuna
                      </span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {cleaner.zones
                          .sort((a, b) =>
                            a.zone.name.localeCompare(b.zone.name),
                          )
                          .map((cz) => (
                            <Badge key={cz.id} variant="neutral">
                              {cz.zone.name}
                            </Badge>
                          ))}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {cleaner.pin ? (
                      <span className="font-mono text-sm">{cleaner.pin}</span>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {cleaner.telegramChatId ? (
                      <Badge variant="success">Connesso</Badge>
                    ) : (
                      <Badge variant="neutral">Non connesso</Badge>
                    )}
                  </TableCell>
                  <TableCell className="px-6 text-right">
                    <CleanerRowActions
                      cleanerId={cleaner.id}
                      cleanerName={cleaner.name}
                      zones={zoneOptions}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-xl font-semibold tracking-tight">
          Riepilogo per zona
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {zoneOptions.map((zone) => {
            const count = zoneCleanerCount.get(zone.id) ?? 0
            return (
              <Card key={zone.id}>
                <CardContent className="flex items-start justify-between gap-3 p-5">
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {zone.name}
                    </div>
                    <div className="text-2xl font-bold">{count}</div>
                    <div className="text-xs text-muted-foreground">
                      cleaner attiv{count === 1 ? "o" : "i"}
                    </div>
                  </div>
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-red text-white">
                    <MapPin className="size-4" />
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      </section>
    </div>
  )
}
