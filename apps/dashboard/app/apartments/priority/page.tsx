import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { PriorityList } from "@/components/priority-list"
import { buttonVariants } from "@/components/ui/button"
import { prisma } from "@/lib/prisma"
import { cn } from "@/lib/utils"

export const dynamic = "force-dynamic"

export default async function ApartmentsPriorityPage() {
  const apartments = await prisma.apartment.findMany({
    where: { active: true },
    orderBy: [{ priority: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      address: true,
      priority: true,
      zone: { select: { id: true, name: true } },
      host: { select: { name: true } },
    },
  })

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        href="/apartments"
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-3")}
      >
        <ArrowLeft className="size-4" />
        Indietro
      </Link>

      <header className="space-y-1">
        <h1 className="page-title">Classifica priorità appartamenti</h1>
        <p className="text-sm text-muted-foreground">
          Trascina le righe per riordinarle. La posizione viene salvata
          automaticamente.
        </p>
      </header>

      <PriorityList
        initialItems={apartments.map((a) => ({
          id: a.id,
          name: a.name,
          address: a.address,
          zoneName: a.zone?.name ?? null,
          host: a.host ? { name: a.host.name } : null,
        }))}
      />
    </div>
  )
}
