import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { CleanerDetailActions } from "@/components/cleaner-detail-actions"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { prisma } from "@/lib/prisma"
import {
  CLEANER_GROUP_LABELS,
  CLEANER_GROUPS,
  type CleanerFormValues,
  type CleanerGroup,
} from "@/lib/schemas/cleaner"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"

const GROUP_BADGE_CLASS: Record<string, string> = {
  CONTRATTI: "bg-emerald-100 text-emerald-700 hover:bg-emerald-100",
  BLACK: "bg-slate-200 text-slate-700 hover:bg-slate-200",
}

export default async function CleanerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const [cleaner, zoneOptions] = await Promise.all([
    prisma.cleaner.findUnique({
      where: { id },
      include: {
        zones: { include: { zone: true } },
      },
    }),
    prisma.zone.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ])

  if (!cleaner) {
    notFound()
  }

  const groupKey: CleanerGroup =
    cleaner.cleanerGroup &&
    (CLEANER_GROUPS as readonly string[]).includes(cleaner.cleanerGroup)
      ? (cleaner.cleanerGroup as CleanerGroup)
      : "CONTRATTI"

  const formInitial: CleanerFormValues = {
    name: cleaner.name,
    phone: cleaner.phone,
    cleanerGroup: groupKey,
    active: cleaner.active,
    zoneIds: cleaner.zones.map((z) => z.zoneId),
  }

  const sortedZones = [...cleaner.zones].sort((a, b) =>
    a.zone.name.localeCompare(b.zone.name),
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/cleaners"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          <ArrowLeft className="size-4" />
          Indietro
        </Link>
        <CleanerDetailActions
          cleanerId={cleaner.id}
          cleanerName={cleaner.name}
          zones={zoneOptions}
          initialValues={formInitial}
          redirectAfterDelete="/cleaners"
        />
      </div>

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">{cleaner.name}</h1>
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
      </header>

      <Tabs defaultValue="info">
        <TabsList>
          <TabsTrigger value="info">Informazioni</TabsTrigger>
          <TabsTrigger value="pulizie">Pulizie</TabsTrigger>
        </TabsList>

        <TabsContent value="info" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Dati cleaner</CardTitle>
              <CardDescription>
                Dati sincronizzati da Airtable
              </CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                <Field label="Nome" value={cleaner.name} />
                <Field label="Telefono" value={cleaner.phone} />
                <Field
                  label="Gruppo"
                  value={
                    cleaner.cleanerGroup
                      ? CLEANER_GROUP_LABELS[
                          cleaner.cleanerGroup as keyof typeof CLEANER_GROUP_LABELS
                        ] ?? cleaner.cleanerGroup
                      : null
                  }
                />
                <Field
                  label="Stato"
                  value={cleaner.active ? "Attivo" : "Archiviato"}
                />
                <div className="sm:col-span-2">
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Zone coperte
                  </dt>
                  <dd className="mt-2">
                    {sortedZones.length === 0 ? (
                      <span className="text-sm text-muted-foreground">
                        Nessuna zona assegnata
                      </span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {sortedZones.map((cz) => (
                          <Badge key={cz.id} variant="outline">
                            {cz.zone.name}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="pulizie" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pulizie</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Lo storico apparirà qui quando il bot Telegram sarà attivo.
              </p>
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
