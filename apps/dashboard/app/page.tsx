import { Building2, MapPin, UserCheck, Users } from "lucide-react"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Home</h1>
        <p className="text-sm text-muted-foreground">
          Panoramica del sistema
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Appartamenti"
          value={apartments}
          icon={<Building2 className="size-4 text-muted-foreground" />}
        />
        <KpiCard
          label="Host"
          value={hosts}
          icon={<Users className="size-4 text-muted-foreground" />}
        />
        <KpiCard
          label="Cleaner attivi"
          value={activeCleaners}
          icon={<UserCheck className="size-4 text-muted-foreground" />}
        />
        <KpiCard
          label="Zone"
          value={zones}
          icon={<MapPin className="size-4 text-muted-foreground" />}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">
          Riepilogo per zona
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {zoneSummary.map((zone) => (
            <Card key={zone.id}>
              <CardHeader>
                <CardTitle className="text-base font-semibold">
                  {zone.name}
                </CardTitle>
                <CardDescription>
                  {zone._count.apartments} appartament
                  {zone._count.apartments === 1 ? "o" : "i"} ·{" "}
                  {zone._count.cleaners} cleaner
                </CardDescription>
              </CardHeader>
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
  icon,
}: {
  label: string
  value: number
  icon: React.ReactNode
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{label}</CardTitle>
        {icon}
      </CardHeader>
      <CardContent>
        <div className="text-3xl font-bold">{value}</div>
      </CardContent>
    </Card>
  )
}
