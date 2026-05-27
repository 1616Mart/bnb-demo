"use client"

import { useCallback, useEffect, useState } from "react"
import { Loader2, RefreshCw } from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import { it } from "date-fns/locale"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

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
const FRESH_THRESHOLD_MS = 2 * 60 * 60 * 1000 // 2h

export function Header() {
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
    <header className="flex h-14 items-center justify-between border-b bg-background px-6">
      <div className="text-base font-semibold tracking-tight">bnb-ops</div>
      <div className="flex items-center gap-3">
        <SyncStatusBadge status={status} />
        <Button
          variant="outline"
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
    return (
      <Badge className="bg-slate-100 text-slate-600 hover:bg-slate-100">
        …
      </Badge>
    )
  }

  if (status.offline) {
    return (
      <Badge
        className={cn(
          "bg-red-100 text-red-700 hover:bg-red-100",
        )}
        title={status.reason ?? "Worker offline"}
      >
        Worker offline
      </Badge>
    )
  }

  if (status.isRunning) {
    return (
      <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100">
        Sync in corso…
      </Badge>
    )
  }

  if (!status.lastSync) {
    return (
      <Badge className="bg-slate-100 text-slate-600 hover:bg-slate-100">
        Mai sincronizzato
      </Badge>
    )
  }

  const finishedAt = new Date(status.lastSync.finishedAt)
  const ageMs = Date.now() - finishedAt.getTime()
  const distance = formatDistanceToNow(finishedAt, {
    addSuffix: true,
    locale: it,
  })

  if (!status.lastSync.success) {
    return (
      <Badge
        className="bg-red-100 text-red-700 hover:bg-red-100"
        title={status.lastSync.error}
      >
        Ultimo sync fallito {distance}
      </Badge>
    )
  }

  if (ageMs > FRESH_THRESHOLD_MS) {
    return (
      <Badge className="bg-red-100 text-red-700 hover:bg-red-100">
        Sync non recente · {distance}
      </Badge>
    )
  }

  return (
    <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
      Ultimo sync {distance}
    </Badge>
  )
}
