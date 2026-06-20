import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { AccessInfoEditor } from "@/components/access-info-editor"
import { ApartmentDetailActions } from "@/components/apartment-detail-actions"
import { BookingCheckinOverride } from "@/components/booking-checkin-override"
import { CheckinEditor } from "@/components/checkin-editor"
import { IcalList } from "@/components/ical-list"
import { KitEditor } from "@/components/kit-editor"
import { LinenLocationsEditor } from "@/components/linen-locations-editor"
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
import type {
  IcalSource as IcalSourceEnum,
  SerializedIcalUrl,
} from "@/lib/schemas/ical-url"
import { buildKitBaseline } from "@/lib/schemas/kit"

export const dynamic = "force-dynamic"

export default async function ApartmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const now = new Date()
  const [apartment, hostOptions, zoneOptions, upcomingBookings, pastBookings, cleanings] =
    await Promise.all([
      prisma.apartment.findUnique({
        where: { id },
        include: {
          host: true,
          zone: true,
          kit: true,
          customLinenItems: { orderBy: { name: "asc" } },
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
      prisma.booking.findMany({
        where: { apartmentId: id, checkOut: { gte: now } },
        orderBy: { checkIn: "asc" },
      }),
      prisma.booking.findMany({
        where: { apartmentId: id, checkOut: { lt: now } },
        orderBy: { checkOut: "desc" },
        take: 10,
      }),
      prisma.cleaning.findMany({
        where: { apartmentId: id },
        orderBy: { scheduledFor: "asc" },
        include: { cleaner: { select: { name: true } } },
        take: 50,
      }),
    ])

  if (!apartment) {
    notFound()
  }

  const kitBaseline = buildKitBaseline(apartment.kit)
  const customLinenBaseline = apartment.customLinenItems.map((c) => ({
    id: c.id,
    name: c.name,
    quantity: c.quantity,
  }))

  const serializedIcals: SerializedIcalUrl[] = apartment.icalUrls.map((feed) => ({
    id: feed.id,
    source: feed.source as IcalSourceEnum,
    url: feed.url,
    active: feed.active,
    lastSyncedAt: feed.lastSyncedAt ? feed.lastSyncedAt.toISOString() : null,
  }))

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
    <div className="mx-auto max-w-7xl space-y-6">
      <Link
        href="/apartments"
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-3")}
      >
        <ArrowLeft className="size-4" />
        Indietro
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1 className="page-title">{apartment.name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            {apartment.bnbCode ? (
              <Badge variant="neutral">{apartment.bnbCode}</Badge>
            ) : null}
            {apartment.zone ? (
              <Badge variant="info">{apartment.zone.name}</Badge>
            ) : null}
            {!apartment.active ? (
              <Badge variant="error">Disattivato</Badge>
            ) : null}
            <span className="text-sm text-muted-foreground">
              Host: <span className="font-medium text-foreground">{apartment.host.name}</span>
            </span>
          </div>
        </div>
        <ApartmentDetailActions
          apartmentId={apartment.id}
          apartmentName={apartment.name}
          hosts={hostOptions}
          zones={zoneOptions}
          initialValues={formInitial}
          redirectAfterDelete="/apartments"
        />
      </header>

      <Tabs defaultValue="generale">
        <TabsList>
          <TabsTrigger value="generale">Generale</TabsTrigger>
          <TabsTrigger value="biancheria">Biancheria</TabsTrigger>
          <TabsTrigger value="accessi">Accessi</TabsTrigger>
          <TabsTrigger value="posizione-biancheria">Posizione biancheria</TabsTrigger>
          <TabsTrigger value="checkin-persona">Check-In persona</TabsTrigger>
          <TabsTrigger value="ical">iCal</TabsTrigger>
          <TabsTrigger value="calendario">Calendario</TabsTrigger>
          <TabsTrigger value="pulizie">Pulizie</TabsTrigger>
        </TabsList>

        <TabsContent value="generale">
          <Card>
            <CardHeader>
              <CardTitle>Informazioni</CardTitle>
              <CardDescription>Dati sincronizzati da Airtable</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                <Field label="Indirizzo" value={apartment.address} />
                <Field label="Host" value={apartment.host.name} />
                <Field label="Email host" value={apartment.host.email} />
                <Field label="Telefono host" value={apartment.host.phone} />
                <Field label="Zona" value={apartment.zone?.name ?? null} />
                <Field label="Max ospiti" value={String(apartment.maxGuests)} />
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

        <TabsContent value="biancheria">
          <Card>
            <CardHeader>
              <CardTitle>Kit biancheria</CardTitle>
              <CardDescription>
                Quantità standard per ogni voce. Imposta 0 per rimuovere una
                voce dal kit (non verrà mostrata al cleaner).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <KitEditor
                apartmentId={apartment.id}
                initialKit={kitBaseline}
                initialCustom={customLinenBaseline}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="accessi">
          <Card>
            <CardHeader>
              <CardTitle>Accessi</CardTitle>
              <CardDescription>
                Istruzioni libere su come accedere all&apos;appartamento
                (codici keypad, posizione chiavi, ascensore…). Vengono mostrate
                ai fattorini nel bot Telegram durante /consegne.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <AccessInfoEditor
                apartmentId={apartment.id}
                initialAccessInfo={apartment.accessInfo}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="posizione-biancheria">
          <Card>
            <CardHeader>
              <CardTitle>Posizione biancheria</CardTitle>
              <CardDescription>
                Dove sta fisicamente la biancheria pulita e dove va lasciata la
                sporca dentro l&apos;appartamento. Sincronizzato con Airtable e
                mostrato ai fattorini nel bot Telegram durante /consegne.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <LinenLocationsEditor
                apartmentId={apartment.id}
                initialClean={apartment.cleanLinenLocation}
                initialDirty={apartment.dirtyLinenLocation}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="checkin-persona" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Default appartamento</CardTitle>
              <CardDescription>
                Stabilisce se di norma le prenotazioni in questo apt richiedono
                un check-in di persona. Le singole prenotazioni qui sotto
                possono fare override.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <CheckinEditor
                apartmentId={apartment.id}
                initialRequires={apartment.requiresInPersonCheckIn}
                initialNotes={apartment.inPersonCheckInNotes}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Prenotazioni future</CardTitle>
              <CardDescription>
                Override per singola prenotazione confermata. &ldquo;Effettivo&rdquo;
                = override se valorizzato, altrimenti default apt.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0 pb-0">
              {(() => {
                const confirmed = upcomingBookings.filter(
                  (b) => b.status === "CONFIRMED",
                )
                if (confirmed.length === 0) {
                  return (
                    <p className="px-6 pb-6 text-sm text-muted-foreground">
                      Nessuna prenotazione confermata futura.
                    </p>
                  )
                }
                return (
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-card-muted hover:bg-card-muted">
                        <TableHead className="px-6">Check-in</TableHead>
                        <TableHead>Ospite</TableHead>
                        <TableHead>Override</TableHead>
                        <TableHead className="px-6">Effettivo</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {confirmed.map((b) => {
                        const effective =
                          b.inPersonCheckInOverride ??
                          apartment.requiresInPersonCheckIn
                        return (
                          <TableRow key={b.id} className="border-border">
                            <TableCell className="px-6 font-medium">
                              {formatDate(b.checkIn)}
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {b.rawSummary ?? "—"}
                              {b.numGuests && b.numGuests > 0 ? (
                                <span className="ml-2 text-xs opacity-70">
                                  👤 {b.numGuests}
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell>
                              <BookingCheckinOverride
                                bookingId={b.id}
                                apartmentDefault={
                                  apartment.requiresInPersonCheckIn
                                }
                                currentOverride={b.inPersonCheckInOverride}
                              />
                            </TableCell>
                            <TableCell className="px-6">
                              {effective ? (
                                <Badge variant="warning">SI persona</Badge>
                              ) : (
                                <Badge variant="neutral">NO</Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                )
              })()}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ical">
          <Card>
            <CardHeader>
              <CardTitle>Feed iCal</CardTitle>
              <CardDescription>
                Aggiungi, modifica o rimuovi le sorgenti calendario. Il prossimo
                sync (ogni 30 min) propaga le modifiche.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <IcalList
                apartmentId={apartment.id}
                initialIcals={serializedIcals}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="calendario" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Prossime prenotazioni</CardTitle>
              <CardDescription>
                Sincronizzate dai feed iCal collegati
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0 pb-0">
              {upcomingBookings.length === 0 ? (
                <p className="px-6 pb-6 text-sm text-muted-foreground">
                  Nessuna prenotazione futura.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="bg-card-muted hover:bg-card-muted">
                      <TableHead className="px-6">Check-in</TableHead>
                      <TableHead>Check-out</TableHead>
                      <TableHead>Notti</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead className="px-6">Stato</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {upcomingBookings.map((b) => (
                      <TableRow key={b.id} className="border-border">
                        <TableCell className="px-6 font-medium">
                          {formatDate(b.checkIn)}
                        </TableCell>
                        <TableCell>{formatDate(b.checkOut)}</TableCell>
                        <TableCell>{nights(b.checkIn, b.checkOut)}</TableCell>
                        <TableCell>
                          <Badge variant="neutral">{b.source}</Badge>
                        </TableCell>
                        <TableCell className="px-6">
                          {b.status === "CONFIRMED" ? (
                            <Badge variant="success">Confermata</Badge>
                          ) : (
                            <Badge variant="error">Cancellata</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {pastBookings.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Storico recente</CardTitle>
                <CardDescription>
                  Ultime {pastBookings.length} prenotazioni passate
                </CardDescription>
              </CardHeader>
              <CardContent className="px-0 pb-0">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-card-muted hover:bg-card-muted">
                      <TableHead className="px-6">Check-in</TableHead>
                      <TableHead>Check-out</TableHead>
                      <TableHead>Notti</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead className="px-6">Stato</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pastBookings.map((b) => (
                      <TableRow
                        key={b.id}
                        className="border-border text-muted-foreground"
                      >
                        <TableCell className="px-6">
                          {formatDate(b.checkIn)}
                        </TableCell>
                        <TableCell>{formatDate(b.checkOut)}</TableCell>
                        <TableCell>{nights(b.checkIn, b.checkOut)}</TableCell>
                        <TableCell>
                          <Badge variant="neutral">{b.source}</Badge>
                        </TableCell>
                        <TableCell className="px-6">
                          {b.status === "CONFIRMED" ? (
                            <Badge variant="neutral">Confermata</Badge>
                          ) : (
                            <Badge variant="error">Cancellata</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>

        <TabsContent value="pulizie">
          <Card>
            <CardHeader>
              <CardTitle>Pulizie programmate</CardTitle>
              <CardDescription>
                Generate automaticamente da check-out delle prenotazioni
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0 pb-0">
              {cleanings.length === 0 ? (
                <p className="px-6 pb-6 text-sm text-muted-foreground">
                  Nessuna pulizia programmata.
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="bg-card-muted hover:bg-card-muted">
                      <TableHead className="px-6">Data</TableHead>
                      <TableHead>Stato</TableHead>
                      <TableHead>Cleaner</TableHead>
                      <TableHead className="px-6">Note</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cleanings.map((c) => (
                      <TableRow key={c.id} className="border-border">
                        <TableCell className="px-6 font-medium">
                          {formatDate(c.scheduledFor)}
                        </TableCell>
                        <TableCell>
                          <CleaningStatusBadge status={c.status} />
                        </TableCell>
                        <TableCell>
                          {c.cleaner ? (
                            c.cleaner.name
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              non assegnato
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="px-6 text-muted-foreground">
                          {c.notes ?? "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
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

const DATE_FORMATTER = new Intl.DateTimeFormat("it-IT", {
  day: "2-digit",
  month: "short",
  year: "numeric",
})

function formatDate(d: Date): string {
  return DATE_FORMATTER.format(d)
}

function nights(checkIn: Date, checkOut: Date): number {
  const ms = checkOut.getTime() - checkIn.getTime()
  return Math.max(1, Math.round(ms / (1000 * 60 * 60 * 24)))
}

const CLEANING_STATUS_LABEL: Record<string, { label: string; variant: "success" | "warning" | "neutral" | "error" }> = {
  SCHEDULED: { label: "Programmata", variant: "neutral" },
  IN_PROGRESS: { label: "In corso", variant: "warning" },
  COMPLETED: { label: "Completata", variant: "success" },
  MISSED: { label: "Saltata", variant: "error" },
}

function CleaningStatusBadge({ status }: { status: string }) {
  const meta = CLEANING_STATUS_LABEL[status] ?? {
    label: status,
    variant: "neutral" as const,
  }
  return <Badge variant={meta.variant}>{meta.label}</Badge>
}
