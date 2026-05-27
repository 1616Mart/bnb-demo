import Link from "next/link"
import { ArrowRight, MapPin } from "lucide-react"

import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { prisma } from "@/lib/prisma"
import { cn } from "@/lib/utils"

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
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Zone</h1>
        <p className="text-sm text-muted-foreground">
          {zones.length} zone gestite dal sync Airtable (sola lettura)
        </p>
      </header>

      {zones.length === 0 ? (
        <div className="rounded-md border border-dashed p-12 text-center text-sm text-muted-foreground">
          Nessuna zona configurata. Lancia il sync da Airtable.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {zones.map((zone) => {
            const aptCount = zone._count.apartments
            const cleanerCount = zone._count.cleaners
            return (
              <Card key={zone.id}>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-base font-semibold">
                    {zone.name}
                  </CardTitle>
                  <MapPin className="size-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold">{aptCount}</div>
                  <CardDescription>
                    appartament{aptCount === 1 ? "o" : "i"} · {cleanerCount}{" "}
                    cleaner
                  </CardDescription>
                </CardContent>
                <CardFooter>
                  <Link
                    href={`/zones/${zone.id}`}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                      "w-full",
                    )}
                  >
                    Vedi dettaglio
                    <ArrowRight className="size-4" />
                  </Link>
                </CardFooter>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
