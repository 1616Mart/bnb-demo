import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Building2, Users } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { prisma } from "@/lib/prisma"
import { CLEANER_GROUP_LABELS } from "@/lib/schemas/cleaner"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"

function groupBadgeVariant(group: string | null): "info" | "neutral" {
  if (group === "CONTRATTI") return "info"
  return "neutral"
}

export default async function ZoneDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const zone = await prisma.zone.findUnique({
    where: { id },
    include: {
      apartments: {
        orderBy: { name: "asc" },
        include: { host: { select: { name: true } } },
      },
      cleaners: { include: { cleaner: true } },
    },
  })

  if (!zone) {
    notFound()
  }

  const cleaners = zone.cleaners
    .map((cz) => cz.cleaner)
    .sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1
      return a.name.localeCompare(b.name)
    })

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <Link
        href="/zones"
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-3")}
      >
        <ArrowLeft className="size-4" />
        Indietro
      </Link>

      <header className="space-y-2">
        <h1 className="page-title">{zone.name}</h1>
        <p className="text-sm text-muted-foreground">
          {zone.apartments.length} appartament
          {zone.apartments.length === 1 ? "o" : "i"} ·{" "}
          {cleaners.length} cleaner
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="size-4 text-muted-foreground" />
              Appartamenti
            </CardTitle>
            <CardDescription>Apt assegnati a questa zona</CardDescription>
          </CardHeader>
          <CardContent>
            {zone.apartments.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nessun appartamento in questa zona.
              </p>
            ) : (
              <ul className="space-y-2">
                {zone.apartments.map((apt) => (
                  <li
                    key={apt.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card-muted px-4 py-3"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/apartments/${apt.id}`}
                        className="block truncate text-sm font-medium hover:underline"
                      >
                        {apt.name}
                      </Link>
                      <div className="truncate text-xs text-muted-foreground">
                        {apt.host.name}
                        {apt.bnbCode ? ` · ${apt.bnbCode}` : ""}
                      </div>
                    </div>
                    {!apt.active ? (
                      <Badge variant="error">Disattivato</Badge>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="size-4 text-muted-foreground" />
              Cleaner
            </CardTitle>
            <CardDescription>Cleaner che coprono questa zona</CardDescription>
          </CardHeader>
          <CardContent>
            {cleaners.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nessun cleaner copre questa zona.
              </p>
            ) : (
              <ul className="space-y-2">
                {cleaners.map((cleaner) => (
                  <li
                    key={cleaner.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card-muted px-4 py-3"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/cleaners/${cleaner.id}`}
                        className="block truncate text-sm font-medium hover:underline"
                      >
                        {cleaner.name}
                      </Link>
                      <div className="truncate text-xs text-muted-foreground">
                        {cleaner.phone ?? "—"}
                      </div>
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-1">
                      {cleaner.cleanerGroup ? (
                        <Badge
                          variant={groupBadgeVariant(cleaner.cleanerGroup)}
                        >
                          {CLEANER_GROUP_LABELS[
                            cleaner.cleanerGroup as keyof typeof CLEANER_GROUP_LABELS
                          ] ?? cleaner.cleanerGroup}
                        </Badge>
                      ) : null}
                      {!cleaner.active ? (
                        <Badge variant="error">Archiviato</Badge>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
