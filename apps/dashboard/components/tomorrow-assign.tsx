"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { CheckCircle2, Circle, Loader2, Send } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import type {
  TomorrowCleaner,
  TomorrowCleaning,
} from "@/lib/schemas/tomorrow"
import { cn } from "@/lib/utils"

type Props = {
  initialCleanings: TomorrowCleaning[]
  cleaners: TomorrowCleaner[]
  dateLabel: string
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

function isAssigned(c: TomorrowCleaning): boolean {
  return Boolean(c.cleanerId) && TIME_RE.test(c.time)
}

export function TomorrowAssign({
  initialCleanings,
  cleaners,
  dateLabel,
}: Props) {
  const router = useRouter()
  const [cleanings, setCleanings] = useState(initialCleanings)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  const totalCount = cleanings.length
  const assignedCount = useMemo(
    () => cleanings.filter(isAssigned).length,
    [cleanings],
  )
  const allAssigned = totalCount > 0 && assignedCount === totalCount

  function patchLocal(id: string, patch: Partial<TomorrowCleaning>) {
    setCleanings((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    )
  }

  async function persist(
    cleaning: TomorrowCleaning,
    next: { cleanerId: string | null; time: string | null },
  ) {
    setSavingId(cleaning.id)
    try {
      const res = await fetch(`/api/tomorrow/${cleaning.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      })
      const data: {
        success: boolean
        data?: { cleanerName: string | null; scheduledFor: string; time: string }
        error?: string
      } = await res.json().catch(() => ({ success: false }))
      if (!res.ok || !data.success || !data.data) {
        toast.error(data.error ?? "Errore durante il salvataggio")
        return
      }
      patchLocal(cleaning.id, {
        cleanerName: data.data.cleanerName,
        scheduledFor: data.data.scheduledFor,
        time: data.data.time,
      })
    } catch {
      toast.error("Errore di rete")
    } finally {
      setSavingId(null)
    }
  }

  function handleCleanerChange(cleaning: TomorrowCleaning, value: string) {
    const cleanerId = value === "" ? null : value
    patchLocal(cleaning.id, {
      cleanerId,
      cleanerName: cleanerId
        ? cleaners.find((cl) => cl.id === cleanerId)?.name ?? null
        : null,
    })
    void persist(cleaning, { cleanerId, time: cleaning.time || null })
  }

  function handleTimeBlur(cleaning: TomorrowCleaning, value: string) {
    const time = value.trim()
    if (time !== "" && !TIME_RE.test(time)) {
      toast.error("Formato ora non valido (HH:MM)")
      return
    }
    if (time === cleaning.time) return
    patchLocal(cleaning.id, { time })
    void persist(cleaning, {
      cleanerId: cleaning.cleanerId,
      time: time || null,
    })
  }

  async function handleConfirm() {
    setConfirming(true)
    try {
      const res = await fetch("/api/tomorrow/confirm", { method: "POST" })
      const data: {
        success: boolean
        error?: string
        data?: { notified: number; candidates: number }
      } = await res.json().catch(() => ({ success: false }))
      if (!res.ok || !data.success) {
        toast.error(data.error ?? "Errore durante la conferma")
        return
      }
      toast.success(
        `Notifiche inviate a ${data.data?.notified ?? "?"}/${data.data?.candidates ?? "?"} cleaner`,
      )
      router.refresh()
    } catch {
      toast.error("Errore di rete")
    } finally {
      setConfirming(false)
    }
  }

  if (totalCount === 0) {
    return (
      <Card className="p-12 text-center text-sm text-muted-foreground">
        Nessuna pulizia in programma per {dateLabel}.
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-lg border border-border bg-card-muted px-4 py-3 text-sm">
        <span>
          <strong>{assignedCount}</strong> / {totalCount} cleaning assegnate
        </span>
        {allAssigned ? (
          <span className="text-emerald-600">Pronte per l&apos;invio</span>
        ) : (
          <span className="text-muted-foreground">
            Mancano {totalCount - assignedCount}
          </span>
        )}
      </div>

      <div className="space-y-2">
        {cleanings.map((cleaning) => {
          const assigned = isAssigned(cleaning)
          const eligibleCleaners = cleaners.filter(
            (cl) =>
              cleaning.zoneId === null || cl.zoneIds.includes(cleaning.zoneId),
          )
          const currentSelectable =
            cleaning.cleanerId &&
            !eligibleCleaners.some((cl) => cl.id === cleaning.cleanerId)
              ? cleaners.find((cl) => cl.id === cleaning.cleanerId)
              : null
          const saving = savingId === cleaning.id
          return (
            <Card key={cleaning.id}>
              <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
                <div className="flex flex-1 items-start gap-3 md:items-center">
                  {assigned ? (
                    <CheckCircle2 className="size-5 shrink-0 text-emerald-600" />
                  ) : (
                    <Circle className="size-5 shrink-0 text-muted-foreground" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate font-medium">
                      {cleaning.apartmentName}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {cleaning.apartmentAddress}
                      {cleaning.zoneName ? ` · ${cleaning.zoneName}` : " · senza zona"}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <select
                    value={cleaning.cleanerId ?? ""}
                    onChange={(e) => handleCleanerChange(cleaning, e.target.value)}
                    disabled={saving}
                    className={cn(
                      "h-9 min-w-[180px] rounded-lg border border-border bg-card px-3 text-sm",
                      "focus:outline-none focus:ring-2 focus:ring-ring",
                      "disabled:cursor-not-allowed disabled:opacity-60",
                    )}
                  >
                    <option value="">Non assegnato</option>
                    {currentSelectable ? (
                      <option value={currentSelectable.id}>
                        {currentSelectable.name} (fuori zona)
                      </option>
                    ) : null}
                    {eligibleCleaners.map((cl) => (
                      <option key={cl.id} value={cl.id}>
                        {cl.name}
                        {cl.hasTelegram ? "" : " · ⚠️ no Telegram"}
                      </option>
                    ))}
                  </select>
                  <Input
                    type="time"
                    defaultValue={cleaning.time}
                    onBlur={(e) => handleTimeBlur(cleaning, e.target.value)}
                    disabled={saving}
                    className="h-9 w-[110px]"
                    placeholder="11:00"
                  />
                  {saving ? (
                    <Loader2 className="size-4 animate-spin text-muted-foreground" />
                  ) : null}
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <div className="sticky bottom-4 flex justify-end">
        <Button
          type="button"
          onClick={handleConfirm}
          disabled={!allAssigned || confirming}
          className="shadow-md"
        >
          {confirming ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Invio in corso…
            </>
          ) : (
            <>
              <Send className="size-4" />
              Conferma e invia Telegram
            </>
          )}
        </Button>
      </div>
    </div>
  )
}
