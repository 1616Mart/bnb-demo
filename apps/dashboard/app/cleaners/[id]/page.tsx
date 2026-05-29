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

function groupBadgeVariant(group: string | null): "info" | "neutral" {
  if (group === "CONTRATTI") return "info"
  return "neutral"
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
      include: { zones: { include: { zone: true } } },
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
    <div className="mx-auto max-w-7xl space-y-6">
      <Link
        href="/cleaners"
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-3")}
      >
        <ArrowLeft className="size-4" />
        Indietro
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <h1 className="page-title">{cleaner.name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            {cleaner.cleanerGroup ? (
              <Badge variant={groupBadgeVariant(cleaner.cleanerGroup)}>
                {CLEANER_GROUP_LABELS[
                  cleaner.cleanerGroup as keyof typeof CLEANER_GROUP_LABELS
                ] ?? cleaner.cleanerGroup}
              </Badge>
            ) : null}
            {!cleaner.active ? <Badge variant="error">Archiviato</Badge> : null}
          </div>
        </div>
        <CleanerDetailActions
          cleanerId={cleaner.id}
          cleanerName={cleaner.name}
          zones={zoneOptions}
          initialValues={formInitial}
          redirectAfterDelete="/cleaners"
        />
      </header>

      <Tabs defaultValue="info">
        <TabsList>
          <TabsTrigger value="info">Informazioni</TabsTrigger>
          <TabsTrigger value="pulizie">Pulizie</TabsTrigger>
        </TabsList>

        <TabsContent value="info">
          <Card>
            <CardHeader>
              <CardTitle>Dati cleaner</CardTitle>
              <CardDescription>Dati sincronizzati da Airtable</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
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
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    PIN bot Telegram
                  </dt>
                  <dd className="mt-1 font-mono text-sm">
                    {cleaner.pin ? (
                      cleaner.pin
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Telegram
                  </dt>
                  <dd className="mt-1">
                    {cleaner.telegramChatId ? (
                      <Badge variant="success">Connesso</Badge>
                    ) : (
                      <Badge variant="neutral">Non connesso</Badge>
                    )}
                  </dd>
                </div>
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
                          <Badge key={cz.id} variant="neutral">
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

        <TabsContent value="pulizie">
          <Card>
            <CardHeader>
              <CardTitle>Pulizie</CardTitle>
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
