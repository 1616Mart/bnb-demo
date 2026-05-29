"use client"

import { useCallback, useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { Loader2, RefreshCw } from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import { it } from "date-fns/locale"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

type SyncStatus = {
  offline: boolean
  reason?: string
  schedule?: string | null
  isRunning?: boolean
  runCount?: number
  lastSync?: {
    startedAt: string
    finishedAt: string
    durationMs: number
    success: boolean
    error?: string
    warnings?: number
  } | null
}

const POLL_INTERVAL_MS = 30_000
const FRESH_THRESHOLD_MS = 2 * 60 * 60 * 1000

function getPageTitle(pathname: string): string {
  if (pathname === "/") return "Home"
  if (pathname === "/apartments") return "Appartamenti"
  if (pathname.startsWith("/apartments/")) return "Dettaglio appartamento"
  if (pathname === "/calendar") return "Calendario"
  if (pathname === "/cleaners") return "Cleaner"
  if (pathname.startsWith("/cleaners/")) return "Dettaglio cleaner"
  if (pathname === "/zones") return "Zone"
  if (pathname.startsWith("/zones/")) return "Dettaglio zona"
  if (pathname === "/linen") return "Biancheria"
  if (pathname === "/warehouse") return "Magazzino"
  if (pathname === "/deliveries") return "Consegne"
  if (pathname === "/alerts") return "Alert"
  if (pathname === "/managers") return "Manager"
  return "Mister Help"
}

export function Header() {
  const pathname = usePathname()
  const title = getPageTitle(pathname)
  const [status, setStatus] = useState<SyncStatus | null>(null)
  const [triggering, setTriggering] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/sync/status", { cache: "no-store" })
      const data: SyncStatus = await res.json()
      setStatus(data)
    } catch {
      setStatus({ offline: true, reason: "fetch failed" })
    }
  }, [])

  useEffect(() => {
    void refresh()
    const id = setInterval(() => void refresh(), POLL_INTERVAL_MS)
    return () => clearInterval(id)
  }, [refresh])

  async function handleTrigger() {
    if (triggering) return
    setTriggering(true)
    try {
      const res = await fetch("/api/sync/trigger", { method: "POST" })
      const data: { success: boolean; error?: string } = await res
        .json()
        .catch(() => ({ success: false, error: "Risposta non valida" }))
      if (res.status === 202 && data.success) {
        toast.success("Sync avviato.")
        void refresh()
      } else if (res.status === 409) {
        toast.info(data.error ?? "Sync già in corso")
        void refresh()
      } else if (res.status === 503) {
        toast.error(data.error ?? "Worker offline")
      } else {
        toast.error(data.error ?? "Errore avvio sync")
      }
    } catch {
      toast.error("Errore di rete")
    } finally {
      setTriggering(false)
    }
  }

  return (
    <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-border bg-card px-8">
      <h1 className="text-lg font-semibold text-foreground">{title}</h1>
      <div className="flex items-center gap-3">
        <SyncStatusBadge status={status} />
        <Button
          variant="outline-blue"
          size="sm"
          onClick={handleTrigger}
          disabled={triggering || status?.isRunning === true}
        >
          {triggering ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <RefreshCw className="size-4" />
          )}
          Sincronizza ora
        </Button>
      </div>
    </header>
  )
}

function SyncStatusBadge({ status }: { status: SyncStatus | null }) {
  if (!status) {
    return <Badge variant="neutral">…</Badge>
  }

  if (status.offline) {
    return (
      <Badge variant="error" title={status.reason ?? "Worker offline"}>
        Worker offline
      </Badge>
    )
  }

  if (status.isRunning) {
    return <Badge variant="warning">Sync in corso…</Badge>
  }

  if (!status.lastSync) {
    return <Badge variant="neutral">Mai sincronizzato</Badge>
  }

  const finishedAt = new Date(status.lastSync.finishedAt)
  const ageMs = Date.now() - finishedAt.getTime()
  const distance = formatDistanceToNow(finishedAt, {
    addSuffix: true,
    locale: it,
  })

  if (!status.lastSync.success) {
    return (
      <Badge variant="error" title={status.lastSync.error}>
        Fallito {distance}
      </Badge>
    )
  }

  if (ageMs > FRESH_THRESHOLD_MS) {
    return <Badge variant="error">Sync non recente · {distance}</Badge>
  }

  return <Badge variant="success">Ultimo sync {distance}</Badge>
}
