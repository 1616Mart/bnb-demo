import Link from "next/link"
import { ArrowRight, MapPin } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

export default async function ZonesPage() {
  const zones = await prisma.zone.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      _count: { select: { apartments: true, cleaners: true } },
    },
  })

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="space-y-1">
        <h1 className="page-title">Zone</h1>
        <p className="text-sm text-muted-foreground">
          {zones.length} zone gestite dal sync Airtable (sola lettura)
        </p>
      </header>

      {zones.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card-muted p-12 text-center text-sm text-muted-foreground">
          Nessuna zona configurata. Lancia il sync da Airtable.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {zones.map((zone) => {
            const aptCount = zone._count.apartments
            const cleanerCount = zone._count.cleaners
            return (
              <Link
                key={zone.id}
                href={`/zones/${zone.id}`}
                className="group"
              >
                <Card className="transition-shadow hover:shadow-md">
                  <CardContent className="p-6">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 space-y-2">
                        <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Zona
                        </div>
                        <div className="text-xl font-semibold tracking-tight">
                          {zone.name}
                        </div>
                      </div>
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-red text-white">
                        <MapPin className="size-5" />
                      </div>
                    </div>
                    <div className="mt-6 flex items-end justify-between gap-4">
                      <div>
                        <div className="text-3xl font-bold">{aptCount}</div>
                        <div className="text-xs text-muted-foreground">
                          {aptCount === 1 ? "appartamento" : "appartamenti"} ·{" "}
                          {cleanerCount} cleaner
                        </div>
                      </div>
                      <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
