import { Building2, MapPin, UserCheck, Users, type LucideIcon } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

export default async function HomePage() {
  const [apartments, hosts, activeCleaners, zones, zoneSummary] =
    await Promise.all([
      prisma.apartment.count(),
      prisma.host.count(),
      prisma.cleaner.count({ where: { active: true } }),
      prisma.zone.count(),
      prisma.zone.findMany({
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          _count: { select: { apartments: true, cleaners: true } },
        },
      }),
    ])

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <header className="space-y-1">
        <h1 className="page-title">Home</h1>
        <p className="text-sm text-muted-foreground">
          Panoramica del sistema
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Appartamenti"
          value={apartments}
          icon={Building2}
        />
        <KpiCard label="Host" value={hosts} icon={Users} />
        <KpiCard
          label="Cleaner attivi"
          value={activeCleaners}
          icon={UserCheck}
        />
        <KpiCard label="Zone" value={zones} icon={MapPin} />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">
          Riepilogo per zona
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {zoneSummary.map((zone) => (
            <Card key={zone.id}>
              <CardContent className="flex items-start justify-between gap-4 p-6">
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    {zone.name}
                  </div>
                  <div className="text-2xl font-bold">
                    {zone._count.apartments}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {zone._count.apartments} apt · {zone._count.cleaners} cleaner
                  </div>
                </div>
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-red text-white">
                  <MapPin className="size-5" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  )
}

function KpiCard({
  label,
  value,
  icon: Icon,
}: {
  label: string
  value: number
  icon: LucideIcon
}) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-4 p-6">
        <div className="min-w-0 space-y-2">
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {label}
          </div>
          <div className="text-4xl font-bold tracking-tight">{value}</div>
        </div>
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-red text-white">
          <Icon className="size-5" />
        </div>
      </CardContent>
    </Card>
  )
}
