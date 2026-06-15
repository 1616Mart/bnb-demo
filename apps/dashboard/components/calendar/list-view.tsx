"use client"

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
import {
  deserialize,
  formatDateShort,
  nights,
  sourceColor,
  type SerializedBooking,
} from "@/lib/calendar-utils"

type Props = {
  bookings: SerializedBooking[]
}

export function ListView({ bookings }: Props) {
  const now = Date.now()
  const upcoming = bookings
    .map(deserialize)
    .filter((b) => b.checkOut.getTime() >= now && b.status !== "CANCELLED")
    .sort((a, b) => a.checkIn.getTime() - b.checkIn.getTime())
  const past = bookings
    .map(deserialize)
    .filter((b) => b.checkOut.getTime() < now)
    .sort((a, b) => b.checkOut.getTime() - a.checkOut.getTime())
    .slice(0, 30)

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Prossime prenotazioni</CardTitle>
          <CardDescription>
            Future e in corso, filtri header applicati
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          {upcoming.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">
              Nessuna prenotazione corrisponde ai filtri.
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
                {upcoming.map((b) => {
                  const col = sourceColor(b.source)
                  return (
                    <TableRow key={b.id} className="border-border">
                      <TableCell className="px-6 font-medium">
                        <Link
                          href={`/apartments/${b.apartmentId}`}
                          className="hover:underline"
                        >
                          {b.apartmentName}
                        </Link>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        <span>{b.rawSummary ?? "—"}</span>
                        {b.numGuests && b.numGuests > 0 ? (
                          <span className="ml-2 text-xs opacity-70">
                            👤 {b.numGuests} ospit{b.numGuests === 1 ? "e" : "i"}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell>{formatDateShort(b.checkIn)}</TableCell>
                      <TableCell>{formatDateShort(b.checkOut)}</TableCell>
                      <TableCell className="text-right">
                        {nights(b.checkIn, b.checkOut)}
                      </TableCell>
                      <TableCell>
                        <span
                          className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium"
                          style={{ backgroundColor: col.bg, color: col.text }}
                        >
                          {col.label}
                        </span>
                      </TableCell>
                      <TableCell className="px-6">
                        {b.status === "CONFIRMED" ? (
                          <Badge variant="success">Confermata</Badge>
                        ) : (
                          <Badge variant="error">Cancellata</Badge>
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

      {past.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Storico recente</CardTitle>
            <CardDescription>
              Ultime {past.length} prenotazioni passate
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-0">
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
                {past.map((b) => {
                  const col = sourceColor(b.source)
                  return (
                    <TableRow
                      key={b.id}
                      className="border-border text-muted-foreground"
                    >
                      <TableCell className="px-6">
                        <Link
                          href={`/apartments/${b.apartmentId}`}
                          className="hover:underline"
                        >
                          {b.apartmentName}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <span>{b.rawSummary ?? "—"}</span>
                        {b.numGuests && b.numGuests > 0 ? (
                          <span className="ml-2 text-xs opacity-70">
                            👤 {b.numGuests} ospit{b.numGuests === 1 ? "e" : "i"}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell>{formatDateShort(b.checkIn)}</TableCell>
                      <TableCell>{formatDateShort(b.checkOut)}</TableCell>
                      <TableCell className="text-right">
                        {nights(b.checkIn, b.checkOut)}
                      </TableCell>
                      <TableCell>
                        <span
                          className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium opacity-70"
                          style={{ backgroundColor: col.bg, color: col.text }}
                        >
                          {col.label}
                        </span>
                      </TableCell>
                      <TableCell className="px-6">
                        {b.status === "CONFIRMED" ? (
                          <Badge variant="neutral">Confermata</Badge>
                        ) : (
                          <Badge variant="error">Cancellata</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
