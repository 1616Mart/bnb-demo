import { ChevronDown } from "lucide-react"

import type { LinenType } from "@prisma/client"

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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

const LINEN_ORDER: LinenType[] = [
  "LENZUOLO_MATRIMONIALE",
  "LENZUOLO_FRANCESE",
  "LENZUOLO_SINGOLO",
  "FEDERA",
  "COPRIPIUMINO_MATRIMONIALE",
  "COPRIPIUMINO_SINGOLO",
  "ASCIUGAMANO_DOCCIA",
  "ASCIUGAMANO_VISO",
  "ASCIUGAMANO_VISO_PICCOLO",
  "ASCIUGAMANO_BIDET",
  "SCENDIBAGNO",
  "TORCIONE_CUCINA",
  "CARTA_IGIENICA",
]

const LINEN_LABELS: Record<LinenType, string> = {
  LENZUOLO_MATRIMONIALE: "Lenzuolo matrimoniale",
  LENZUOLO_FRANCESE: "Lenzuolo francese",
  LENZUOLO_SINGOLO: "Lenzuolo singolo",
  FEDERA: "Federa",
  COPRIPIUMINO_MATRIMONIALE: "Copripiumino matrimoniale",
  COPRIPIUMINO_SINGOLO: "Copripiumino singolo",
  ASCIUGAMANO_DOCCIA: "Asciugamano doccia",
  ASCIUGAMANO_VISO: "Asciugamano viso",
  ASCIUGAMANO_VISO_PICCOLO: "Asciugamano viso piccolo",
  ASCIUGAMANO_BIDET: "Asciugamano bidet",
  SCENDIBAGNO: "Scendibagno",
  TORCIONE_CUCINA: "Torcione cucina",
  CARTA_IGIENICA: "Carta igienica",
}

export default async function LinenPage() {
  const [kitTotals, stockTotals, hosts, warehouseStocks] = await Promise.all([
    prisma.kitItem.groupBy({
      by: ["linenType"],
      _sum: { quantity: true },
    }),
    prisma.linenStock.groupBy({
      by: ["linenType"],
      _sum: { quantity: true },
    }),
    prisma.host.findMany({
      orderBy: { name: "asc" },
      include: {
        apartments: {
          orderBy: { name: "asc" },
          include: { kit: true, stockItems: true },
        },
      },
    }),
    prisma.warehouseStock.findMany({ orderBy: { linenType: "asc" } }),
  ])

  const kitByType = new Map<LinenType, number>()
  for (const row of kitTotals) {
    kitByType.set(row.linenType, row._sum.quantity ?? 0)
  }
  const stockByType = new Map<LinenType, number>()
  for (const row of stockTotals) {
    stockByType.set(row.linenType, row._sum.quantity ?? 0)
  }

  const grandKit = Array.from(kitByType.values()).reduce((a, b) => a + b, 0)
  const grandStock = Array.from(stockByType.values()).reduce((a, b) => a + b, 0)

  const totalApartments = hosts.reduce(
    (acc, host) => acc + host.apartments.length,
    0,
  )

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="space-y-1">
        <h1 className="page-title">Biancheria</h1>
        <p className="text-sm text-muted-foreground">
          Vista aggregata su tutti gli appartamenti ({totalApartments} apt)
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <select
            className="h-9 appearance-none rounded-lg border border-border bg-card pl-3 pr-9 text-sm disabled:opacity-60"
            disabled
            defaultValue=""
          >
            <option value="">Tutti gli host</option>
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        </div>
        <div className="relative">
          <select
            className="h-9 appearance-none rounded-lg border border-border bg-card pl-3 pr-9 text-sm disabled:opacity-60"
            disabled
            defaultValue=""
          >
            <option value="">Tutte le zone</option>
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Inventario centrale</CardTitle>
          <CardDescription>
            Stock totale magazzino vs distribuito negli apt
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          {warehouseStocks.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">
              Inventario non configurato. Crea la tabella Inventario su Airtable
              e setta <code>AIRTABLE_TABLE_INVENTARIO</code>.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-card-muted hover:bg-card-muted">
                  <TableHead className="px-6">Tipo</TableHead>
                  <TableHead className="text-right">Totale</TableHead>
                  <TableHead className="text-right">Distribuito</TableHead>
                  <TableHead className="text-right">Residuo</TableHead>
                  <TableHead className="text-right">Soglia</TableHead>
                  <TableHead className="px-6">Stato</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {warehouseStocks.map((stock) => {
                  const distributed = kitByType.get(stock.linenType) ?? 0
                  const residual = stock.total - distributed
                  const low = residual < stock.minThreshold
                  return (
                    <TableRow key={stock.id} className="border-border">
                      <TableCell className="px-6 font-medium">
                        {LINEN_LABELS[stock.linenType]}
                      </TableCell>
                      <TableCell className="text-right">{stock.total}</TableCell>
                      <TableCell className="text-right">{distributed}</TableCell>
                      <TableCell className="text-right font-semibold">
                        {residual}
                      </TableCell>
                      <TableCell className="text-right">
                        {stock.minThreshold}
                      </TableCell>
                      <TableCell className="px-6">
                        {low ? (
                          <Badge variant="error">Sotto soglia</Badge>
                        ) : (
                          <Badge variant="success">OK</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
        <p className="px-6 pb-6 pt-2 text-xs text-muted-foreground">
          Modifica questi valori nella tabella Inventario su Airtable.
        </p>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Riepilogo per tipo</CardTitle>
          <CardDescription>
            Kit standard totale vs stock attuale totale
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-card-muted hover:bg-card-muted">
                <TableHead className="px-6">Tipo</TableHead>
                <TableHead className="text-right">Kit totale</TableHead>
                <TableHead className="text-right">Stock totale</TableHead>
                <TableHead className="px-6 text-right">Differenza</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {LINEN_ORDER.map((type) => {
                const kit = kitByType.get(type) ?? 0
                const stock = stockByType.get(type) ?? 0
                const diff = stock - kit
                const muted = kit === 0 && stock === 0
                return (
                  <TableRow
                    key={type}
                    className={cn(
                      "border-border",
                      muted && "text-muted-foreground",
                    )}
                  >
                    <TableCell className="px-6 font-medium">
                      {LINEN_LABELS[type]}
                    </TableCell>
                    <TableCell className="text-right">{kit}</TableCell>
                    <TableCell className="text-right">{stock}</TableCell>
                    <TableCell className="px-6 text-right">
                      <DiffBadge diff={diff} muted={muted} />
                    </TableCell>
                  </TableRow>
                )
              })}
              <TableRow className="border-t-2 border-border bg-card-muted hover:bg-card-muted">
                <TableCell className="px-6 font-semibold">Totale</TableCell>
                <TableCell className="text-right font-semibold">
                  {grandKit}
                </TableCell>
                <TableCell className="text-right font-semibold">
                  {grandStock}
                </TableCell>
                <TableCell className="px-6 text-right">
                  <DiffBadge diff={grandStock - grandKit} muted={false} />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold tracking-tight">
          Per appartamento
        </h2>
        {hosts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card-muted p-8 text-center text-sm text-muted-foreground">
            Nessun appartamento trovato.
          </div>
        ) : (
          <Accordion type="multiple" className="space-y-3">
            {hosts.map((host) => {
              const aptCount = host.apartments.length
              if (aptCount === 0) return null
              return (
                <AccordionItem
                  key={host.id}
                  value={host.id}
                  className="overflow-hidden rounded-xl border border-border bg-card shadow-sm"
                >
                  <AccordionTrigger className="px-6 py-4 hover:no-underline">
                    <div className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-left">
                      <span className="text-base font-semibold">
                        {host.name}
                      </span>
                      <Badge variant="neutral" className="ml-auto mr-2">
                        {aptCount} apt
                      </Badge>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="border-t border-border bg-card-muted/40 p-6">
                    <div className="space-y-4">
                      {host.apartments.map((apt) => {
                        const kitMap = new Map<LinenType, number>(
                          apt.kit.map((k) => [k.linenType, k.quantity]),
                        )
                        const stockMap = new Map<LinenType, number>(
                          apt.stockItems.map((s) => [s.linenType, s.quantity]),
                        )
                        const rows = LINEN_ORDER.map((type) => ({
                          type,
                          kit: kitMap.get(type) ?? 0,
                          stock: stockMap.get(type) ?? 0,
                        })).filter((r) => r.kit > 0 || r.stock > 0)
                        return (
                          <div key={apt.id} className="space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium">
                                {apt.name}
                              </span>
                              {apt.bnbCode ? (
                                <Badge variant="neutral">{apt.bnbCode}</Badge>
                              ) : null}
                            </div>
                            <div className="overflow-hidden rounded-lg border border-border bg-card">
                              <Table>
                                <TableHeader>
                                  <TableRow className="bg-card-muted hover:bg-card-muted">
                                    <TableHead className="px-4">Tipo</TableHead>
                                    <TableHead className="text-right">
                                      Kit
                                    </TableHead>
                                    <TableHead className="text-right">
                                      Stock
                                    </TableHead>
                                    <TableHead className="px-4 text-right">
                                      Diff
                                    </TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {rows.map((r) => (
                                    <TableRow
                                      key={r.type}
                                      className="border-border"
                                    >
                                      <TableCell className="px-4 font-medium">
                                        {LINEN_LABELS[r.type]}
                                      </TableCell>
                                      <TableCell className="text-right">
                                        {r.kit}
                                      </TableCell>
                                      <TableCell className="text-right">
                                        {r.stock}
                                      </TableCell>
                                      <TableCell className="px-4 text-right">
                                        <DiffBadge
                                          diff={r.stock - r.kit}
                                          muted={false}
                                        />
                                      </TableCell>
                                    </TableRow>
                                  ))}
                                </TableBody>
                              </Table>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              )
            })}
          </Accordion>
        )}
      </section>
    </div>
  )
}

function DiffBadge({ diff, muted }: { diff: number; muted: boolean }) {
  if (muted) {
    return <span className="text-xs text-muted-foreground">—</span>
  }
  return (
    <Badge variant={diff >= 0 ? "info" : "error"} className="font-mono">
      {diff >= 0 ? "+" : ""}
      {diff}
    </Badge>
  )
}
