import Link from "next/link"
import { ListOrdered, Map as MapIcon } from "lucide-react"

import { ApartmentCreateButton } from "@/components/apartment-create-button"
import { ApartmentRowActions } from "@/components/apartment-row-actions"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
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
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="page-title">Appartamenti</h1>
          <p className="text-sm text-muted-foreground">
            {totalApartments} appartament
            {totalApartments === 1 ? "o" : "i"} su {hosts.length} host
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/map"
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            <MapIcon className="size-4" />
            Mappa
          </Link>
          <Link
            href="/apartments/priority"
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            <ListOrdered className="size-4" />
            Modifica priorità
          </Link>
          <ApartmentCreateButton hosts={hostOptions} zones={zoneOptions} />
        </div>
      </header>

      {hosts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card-muted p-12 text-center text-sm text-muted-foreground">
          Nessun host trovato. Lancia il sync da Airtable.
        </div>
      ) : (
        <Accordion className="space-y-3">
          {hosts.map((host) => (
            <AccordionItem
              key={host.id}
              value={host.id}
              className="overflow-hidden rounded-xl border border-border bg-card shadow-sm"
            >
              <AccordionTrigger className="px-6 py-4 hover:no-underline">
                <div className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-left">
                  <span className="text-base font-semibold">{host.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {host.email ?? "—"} · {host.phone ?? "—"}
                  </span>
                  <Badge variant="neutral" className="ml-auto mr-2">
                    {host.apartments.length} apt
                  </Badge>
                </div>
              </AccordionTrigger>
              <AccordionContent className="border-t border-border bg-card-muted/40 px-0 pb-0">
                {host.apartments.length === 0 ? (
                  <p className="px-6 py-4 text-sm text-muted-foreground">
                    Nessun appartamento.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-card-muted hover:bg-card-muted">
                        <TableHead className="px-6">Nome</TableHead>
                        <TableHead>Indirizzo</TableHead>
                        <TableHead>Zona</TableHead>
                        <TableHead className="text-right">Max ospiti</TableHead>
                        <TableHead>BnB code</TableHead>
                        <TableHead className="px-6 text-right">Azioni</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {host.apartments.map((apt) => (
                        <TableRow key={apt.id} className="border-border">
                          <TableCell className="px-6 font-medium">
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
                              <Badge variant="info">{apt.zone.name}</Badge>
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
                          <TableCell className="px-6 text-right">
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
