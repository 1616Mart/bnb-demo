import Link from "next/link"
import { ChevronDown, Search } from "lucide-react"

import { ApartmentCreateButton } from "@/components/apartment-create-button"
import { ApartmentRowActions } from "@/components/apartment-row-actions"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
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

export default async function ApartmentsPage() {
  const [hosts, zoneOptions] = await Promise.all([
    prisma.host.findMany({
      orderBy: { name: "asc" },
      include: {
        apartments: {
          orderBy: { name: "asc" },
          include: { zone: true },
        },
      },
    }),
    prisma.zone.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ])

  const hostOptions = hosts.map((h) => ({ id: h.id, name: h.name }))

  const totalApartments = hosts.reduce(
    (acc, host) => acc + host.apartments.length,
    0,
  )

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Appartamenti</h1>
          <p className="text-sm text-muted-foreground">
            {totalApartments} appartament
            {totalApartments === 1 ? "o" : "i"} su {hosts.length} host
          </p>
        </div>
        <ApartmentCreateButton hosts={hostOptions} zones={zoneOptions} />
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Cerca per nome o host…"
            className="pl-9"
            disabled
          />
        </div>
        <div className="relative">
          <select
            className="h-9 appearance-none rounded-md border bg-background pl-3 pr-9 text-sm shadow-xs disabled:opacity-60"
            disabled
            defaultValue=""
          >
            <option value="">Tutte le zone</option>
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        </div>
      </div>

      {hosts.length === 0 ? (
        <div className="rounded-md border border-dashed p-12 text-center text-sm text-muted-foreground">
          Nessun host trovato. Lancia il sync da Airtable.
        </div>
      ) : (
        <Accordion type="multiple" className="space-y-2">
          {hosts.map((host) => (
            <AccordionItem
              key={host.id}
              value={host.id}
              className="rounded-md border bg-card"
            >
              <AccordionTrigger className="px-4 hover:no-underline">
                <div className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-left">
                  <span className="text-base font-semibold">{host.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {host.email ?? "—"} · {host.phone ?? "—"}
                  </span>
                  <Badge variant="secondary" className="ml-auto mr-2">
                    {host.apartments.length} apt
                  </Badge>
                </div>
              </AccordionTrigger>
              <AccordionContent className="px-4 pt-0">
                {host.apartments.length === 0 ? (
                  <p className="py-2 text-sm text-muted-foreground">
                    Nessun appartamento.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Nome</TableHead>
                        <TableHead>Indirizzo</TableHead>
                        <TableHead>Zona</TableHead>
                        <TableHead className="text-right">
                          Max ospiti
                        </TableHead>
                        <TableHead>BnB code</TableHead>
                        <TableHead className="text-right">Azioni</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {host.apartments.map((apt) => (
                        <TableRow key={apt.id}>
                          <TableCell className="font-medium">
                            <Link
                              href={`/apartments/${apt.id}`}
                              className="hover:underline"
                            >
                              {apt.name}
                            </Link>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {apt.address}
                          </TableCell>
                          <TableCell>
                            {apt.zone ? (
                              <Badge variant="outline">{apt.zone.name}</Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                —
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {apt.maxGuests}
                          </TableCell>
                          <TableCell>
                            {apt.bnbCode ?? (
                              <span className="text-xs text-muted-foreground">
                                —
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <ApartmentRowActions
                              apartmentId={apt.id}
                              apartmentName={apt.name}
                              hosts={hostOptions}
                              zones={zoneOptions}
                            />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </div>
  )
}
