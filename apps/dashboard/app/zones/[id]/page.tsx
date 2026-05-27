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

const GROUP_BADGE_CLASS: Record<string, string> = {
  CONTRATTI: "bg-emerald-100 text-emerald-700 hover:bg-emerald-100",
  BLACK: "bg-slate-200 text-slate-700 hover:bg-slate-200",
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
      cleaners: {
        include: { cleaner: true },
      },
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/zones"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          <ArrowLeft className="size-4" />
          Indietro
        </Link>
      </div>

      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">{zone.name}</h1>
        <p className="text-sm text-muted-foreground">
          {zone.apartments.length} appartament
          {zone.apartments.length === 1 ? "o" : "i"} ·{" "}
          {cleaners.length} cleaner
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="size-4 text-muted-foreground" />
              Appartamenti
            </CardTitle>
            <CardDescription>
              Apt assegnati a questa zona
            </CardDescription>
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
                    className="flex items-center justify-between gap-3 rounded-md border bg-background px-3 py-2"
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
                      <Badge
                        variant="outline"
                        className="border-destructive/50 text-destructive"
                      >
                        Disattivato
                      </Badge>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-muted-foreground" />
              Cleaner
            </CardTitle>
            <CardDescription>
              Cleaner che coprono questa zona
            </CardDescription>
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
                    className="flex items-center justify-between gap-3 rounded-md border bg-background px-3 py-2"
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
                          className={cn(
                            GROUP_BADGE_CLASS[cleaner.cleanerGroup] ??
                              "bg-slate-200 text-slate-700",
                          )}
                        >
                          {CLEANER_GROUP_LABELS[
                            cleaner.cleanerGroup as keyof typeof CLEANER_GROUP_LABELS
                          ] ?? cleaner.cleanerGroup}
                        </Badge>
                      ) : null}
                      {!cleaner.active ? (
                        <Badge
                          variant="outline"
                          className="border-destructive/50 text-destructive"
                        >
                          Archiviato
                        </Badge>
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
