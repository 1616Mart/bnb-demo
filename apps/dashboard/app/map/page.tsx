import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import MapLoader from "./MapLoader"

export const dynamic = "force-dynamic"

export default function MapPage() {
  return (
    <div className="space-y-4">
      <Link
        href="/apartments"
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-3")}
      >
        <ArrowLeft className="size-4" />
        Torna ad Appartamenti
      </Link>
      <header className="space-y-1">
        <h1 className="page-title">Mappa appartamenti</h1>
        <p className="text-sm text-muted-foreground">
          Visualizza la posizione degli appartamenti e correggi a mano quelli
          senza coordinate o segnalati come da rivedere.
        </p>
      </header>
      <MapLoader />
    </div>
  )
}
