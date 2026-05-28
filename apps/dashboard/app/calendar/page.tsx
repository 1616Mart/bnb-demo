import Link from "next/link"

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

export const dynamic = "force-dynamic"

const DATE_FORMATTER = new Intl.DateTimeFormat("it-IT", {
  day: "2-digit",
  month: "short",
  year: "numeric",
})

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("it-IT", {
  day: "2-digit",
  month: "short",
  weekday: "short",
})

function formatDate(d: Date): string {
  return DATE_FORMATTER.format(d)
}

function formatShort(d: Date): string {
  return DATE_TIME_FORMATTER.format(d)
}

function nights(checkIn: Date, checkOut: Date): number {
  const ms = checkOut.getTime() - checkIn.getTime()
  return Math.max(1, Math.round(ms / (1000 * 60 * 60 * 24)))
}

const CLEANING_STATUS_LABEL: Record<
  string,
  { label: string; variant: "success" | "warning" | "neutral" | "error" }
> = {
  SCHEDULED: { label: "Programmata", variant: "neutral" },
  IN_PROGRESS: { label: "In corso", variant: "warning" },
  COMPLETED: { label: "Completata", variant: "success" },
  MISSED: { label: "Saltata", variant: "error" },
}

export default async function CalendarPage() {
  const now = new Date()
  const [bookings, cleanings] = await Promise.all([
    prisma.booking.findMany({
      where: { checkOut: { gte: now } },
      orderBy: { checkIn: "asc" },
      include: {
        apartment: { select: { id: true, name: true } },
      },
    }),
    prisma.cleaning.findMany({
      where: { scheduledFor: { gte: now } },
      orderBy: { scheduledFor: "asc" },
      include: {
        apartment: { select: { id: true, name: true } },
        cleaner: { select: { id: true, name: true } },
      },
    }),
  ])

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <header className="space-y-1">
        <h1 className="page-title">Calendario</h1>
        <p className="text-sm text-muted-foreground">
          {bookings.length} prenotazion{bookings.length === 1 ? "e" : "i"} in
          arrivo · {cleanings.length} puliz{cleanings.length === 1 ? "ia" : "ie"}{" "}
          programmat{cleanings.length === 1 ? "a" : "e"}
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Prossime prenotazioni</CardTitle>
          <CardDescription>
            Future e in corso (checkOut ≥ oggi), tutte gli appartamenti
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          {bookings.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">
              Nessuna prenotazione attiva. Lancia un iCal sync per
              recuperare i dati.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-card-muted hover:bg-card-muted">
                  <TableHead className="px-6">Appartamento</TableHead>
                  <TableHead>Ospite</TableHead>
                  <TableHead>Check-in</TableHead>
                  <TableHead>Check-out</TableHead>
                  <TableHead className="text-right">Notti</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead className="px-6">Stato</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bookings.map((b) => (
                  <TableRow key={b.id} className="border-border">
                    <TableCell className="px-6 font-medium">
                      <Link
                        href={`/apartments/${b.apartment.id}`}
                        className="hover:underline"
                      >
                        {b.apartment.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {b.rawSummary ?? "—"}
                    </TableCell>
                    <TableCell>{formatDate(b.checkIn)}</TableCell>
                    <TableCell>{formatDate(b.checkOut)}</TableCell>
                    <TableCell className="text-right">
                      {nights(b.checkIn, b.checkOut)}
                    </TableCell>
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

      <Card>
        <CardHeader>
          <CardTitle>Pulizie programmate</CardTitle>
          <CardDescription>
            Generate automaticamente dai check-out delle prenotazioni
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
                  <TableHead>Appartamento</TableHead>
                  <TableHead>Stato</TableHead>
                  <TableHead className="px-6">Cleaner</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cleanings.map((c) => {
                  const meta = CLEANING_STATUS_LABEL[c.status] ?? {
                    label: c.status,
                    variant: "neutral" as const,
                  }
                  return (
                    <TableRow key={c.id} className="border-border">
                      <TableCell className="px-6">
                        <div className="font-medium">
                          {formatDate(c.scheduledFor)}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {formatShort(c.scheduledFor)}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/apartments/${c.apartment.id}`}
                          className="font-medium hover:underline"
                        >
                          {c.apartment.name}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                      </TableCell>
                      <TableCell className="px-6">
                        {c.cleaner ? (
                          <Link
                            href={`/cleaners/${c.cleaner.id}`}
                            className="hover:underline"
                          >
                            {c.cleaner.name}
                          </Link>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            non assegnato
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
