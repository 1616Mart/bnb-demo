import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ExternalLink } from "lucide-react"

import type { LinenType } from "@prisma/client"

import { ApartmentDetailActions } from "@/components/apartment-detail-actions"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import { prisma } from "@/lib/prisma"
import {
  EMPTY_ICAL,
  EMPTY_KIT,
  ICAL_SOURCES,
  LINEN_KEYS,
  type ApartmentFormValues,
  type IcalSourceKey,
  type LinenKey,
} from "@/lib/schemas/apartment"

export const dynamic = "force-dynamic"

const LINEN_LABELS: Record<LinenType, string> = {
  LENZUOLO_SINGOLO: "Lenzuolo singolo",
  LENZUOLO_MATRIMONIALE: "Lenzuolo matrimoniale",
  LENZUOLO_FRANCESE: "Lenzuolo francese",
  FEDERA: "Federa",
  COPRIPIUMINO_SINGOLO: "Copripiumino singolo",
  COPRIPIUMINO_MATRIMONIALE: "Copripiumino matrimoniale",
  ASCIUGAMANO_DOCCIA: "Asciugamano doccia",
  ASCIUGAMANO_VISO: "Asciugamano viso",
  ASCIUGAMANO_BIDET: "Asciugamano bidet",
  SCENDIBAGNO: "Scendibagno",
  TORCIONE_CUCINA: "Torcione cucina",
  CARTA_IGIENICA: "Carta igienica",
}

const LINEN_ORDER: LinenType[] = [
  "LENZUOLO_MATRIMONIALE",
  "LENZUOLO_FRANCESE",
  "LENZUOLO_SINGOLO",
  "FEDERA",
  "COPRIPIUMINO_MATRIMONIALE",
  "COPRIPIUMINO_SINGOLO",
  "ASCIUGAMANO_DOCCIA",
  "ASCIUGAMANO_VISO",
  "ASCIUGAMANO_BIDET",
  "SCENDIBAGNO",
  "TORCIONE_CUCINA",
  "CARTA_IGIENICA",
]

const ICAL_FEED_LABELS: Record<string, string> = {
  BOOKING: "Booking.com",
  GUESTY: "Guesty",
  AIRBNB: "Airbnb",
  KROSSBOOKING: "Krossbooking",
  LODGIFY: "Lodgify",
  ALTRO: "Altro",
}

export default async function ApartmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const [apartment, hostOptions, zoneOptions] = await Promise.all([
    prisma.apartment.findUnique({
      where: { id },
      include: {
        host: true,
        zone: true,
        kit: true,
        stockItems: true,
        icalUrls: true,
      },
    }),
    prisma.host.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.zone.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ])

  if (!apartment) {
    notFound()
  }

  const kitByType = new Map(apartment.kit.map((k) => [k.linenType, k.quantity]))
  const stockByType = new Map(
    apartment.stockItems.map((s) => [s.linenType, s.quantity]),
  )

  const sortedIcal = [...apartment.icalUrls].sort((a, b) =>
    a.source.localeCompare(b.source),
  )

  const formKit = { ...EMPTY_KIT }
  for (const item of apartment.kit) {
    if (LINEN_KEYS.includes(item.linenType as LinenKey)) {
      formKit[item.linenType as LinenKey] = item.quantity
    }
  }
  const formIcal = { ...EMPTY_ICAL }
  for (const feed of apartment.icalUrls) {
    if (ICAL_SOURCES.includes(feed.source as IcalSourceKey)) {
      formIcal[feed.source as IcalSourceKey] = feed.url
    }
  }
  const formInitial: ApartmentFormValues = {
    name: apartment.name,
    address: apartment.address,
    bnbCode: apartment.bnbCode ?? "",
    hostId: apartment.hostId,
    zoneId: apartment.zoneId,
    maxGuests: apartment.maxGuests,
    cleanerNotes: apartment.cleanerNotes,
    kit: formKit,
    icalUrls: formIcal,
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/apartments"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          <ArrowLeft className="size-4" />
          Indietro
        </Link>
        <ApartmentDetailActions
          apartmentId={apartment.id}
          apartmentName={apartment.name}
          hosts={hostOptions}
          zones={zoneOptions}
          initialValues={formInitial}
          redirectAfterDelete="/apartments"
        />
      </div>

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">
            {apartment.name}
          </h1>
          {apartment.bnbCode ? (
            <Badge variant="secondary">{apartment.bnbCode}</Badge>
          ) : null}
          {apartment.zone ? (
            <Badge variant="outline">{apartment.zone.name}</Badge>
          ) : null}
          {!apartment.active ? (
            <Badge variant="destructive">Disattivato</Badge>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">
          Host: <span className="font-medium">{apartment.host.name}</span>
        </p>
      </header>

      <Tabs defaultValue="generale">
        <TabsList>
          <TabsTrigger value="generale">Generale</TabsTrigger>
          <TabsTrigger value="biancheria">Biancheria</TabsTrigger>
          <TabsTrigger value="ical">iCal</TabsTrigger>
          <TabsTrigger value="calendario">Calendario</TabsTrigger>
          <TabsTrigger value="pulizie">Pulizie</TabsTrigger>
        </TabsList>

        <TabsContent value="generale" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Informazioni</CardTitle>
              <CardDescription>
                Dati sincronizzati da Airtable
              </CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                <Field label="Indirizzo" value={apartment.address} />
                <Field label="Host" value={apartment.host.name} />
                <Field label="Email host" value={apartment.host.email} />
                <Field label="Telefono host" value={apartment.host.phone} />
                <Field label="Zona" value={apartment.zone?.name ?? null} />
                <Field
                  label="Max ospiti"
                  value={String(apartment.maxGuests)}
                />
                <Field label="BnB code" value={apartment.bnbCode} />
                <Field
                  label="Stato"
                  value={apartment.active ? "Attivo" : "Disattivato"}
                />
                <div className="sm:col-span-2">
                  <Field
                    label="Note per cleaner"
                    value={apartment.cleanerNotes}
                  />
                </div>
              </dl>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="biancheria" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Kit biancheria</CardTitle>
              <CardDescription>
                Kit standard vs stock attuale
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tipo</TableHead>
                    <TableHead className="text-right">Kit standard</TableHead>
                    <TableHead className="text-right">
                      Stock attuale
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {LINEN_ORDER.map((type) => {
                    const kit = kitByType.get(type) ?? 0
                    const stock = stockByType.get(type) ?? 0
                    const muted = kit === 0 && stock === 0
                    return (
                      <TableRow
                        key={type}
                        className={muted ? "text-muted-foreground" : ""}
                      >
                        <TableCell className="font-medium">
                          {LINEN_LABELS[type]}
                        </TableCell>
                        <TableCell className="text-right">{kit}</TableCell>
                        <TableCell className="text-right">{stock}</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ical" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Feed iCal</CardTitle>
              <CardDescription>
                Sorgenti calendario configurate
              </CardDescription>
            </CardHeader>
            <CardContent>
              {sortedIcal.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nessun iCal configurato.
                </p>
              ) : (
                <ul className="space-y-2">
                  {sortedIcal.map((feed) => (
                    <li
                      key={feed.id}
                      className="flex items-center justify-between gap-3 rounded-md border bg-background px-3 py-2"
                    >
                      <div>
                        <div className="text-sm font-medium">
                          {ICAL_FEED_LABELS[feed.source] ?? feed.source}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {feed.url}
                        </div>
                      </div>
                      <a
                        href={feed.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(
                          buttonVariants({ variant: "ghost", size: "sm" }),
                        )}
                      >
                        Apri
                        <ExternalLink className="size-4" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="calendario" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Calendario</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Le prenotazioni appariranno qui quando configureremo il sync
                iCal.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="pulizie" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pulizie</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Lo storico apparirà qui quando il bot Telegram sarà attivo.
              </p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

function Field({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-1 text-sm">
        {value && value.length > 0 ? (
          value
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </dd>
    </div>
  )
}
