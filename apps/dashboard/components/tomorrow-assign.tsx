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
  TomorrowCourier,
  TomorrowDelivery,
} from "@/lib/schemas/tomorrow"
import { cn } from "@/lib/utils"

type Props = {
  initialCleanings: TomorrowCleaning[]
  cleaners: TomorrowCleaner[]
  initialDeliveries: TomorrowDelivery[]
  couriers: TomorrowCourier[]
  dateLabel: string
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

function isCleaningAssigned(c: TomorrowCleaning): boolean {
  return Boolean(c.cleanerId) && TIME_RE.test(c.time)
}

function isDeliveryAssigned(d: TomorrowDelivery): boolean {
  return Boolean(d.courierId)
}

export function TomorrowAssign({
  initialCleanings,
  cleaners,
  initialDeliveries,
  couriers,
  dateLabel,
}: Props) {
  const router = useRouter()
  const [cleanings, setCleanings] = useState(initialCleanings)
  const [deliveries, setDeliveries] = useState(initialDeliveries)
  const [savingCleaningId, setSavingCleaningId] = useState<string | null>(null)
  const [savingDeliveryId, setSavingDeliveryId] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  const cleaningCount = cleanings.length
  const cleaningAssignedCount = useMemo(
    () => cleanings.filter(isCleaningAssigned).length,
    [cleanings],
  )
  const allCleaningsAssigned =
    cleaningCount === 0 || cleaningAssignedCount === cleaningCount

  const deliveryCount = deliveries.length
  const deliveryAssignedCount = useMemo(
    () => deliveries.filter(isDeliveryAssigned).length,
    [deliveries],
  )
  const allDeliveriesAssigned =
    deliveryCount === 0 || deliveryAssignedCount === deliveryCount

  // Almeno 1 cleaning o delivery con assegnazione valida: l'invio è consentito
  // anche con assegnazione parziale (le non assegnate attendono un 2° round).
  const cleaningsWithAssignment = cleanings.filter((c) => !!c.cleanerId).length
  const deliveriesWithAssignment = deliveries.filter((d) => !!d.courierId).length
  const totalAssigned = cleaningsWithAssignment + deliveriesWithAssignment
  const canConfirm = totalAssigned > 0

  function patchCleaningLocal(id: string, patch: Partial<TomorrowCleaning>) {
    setCleanings((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    )
  }

  function patchDeliveryLocal(id: string, patch: Partial<TomorrowDelivery>) {
    setDeliveries((prev) =>
      prev.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    )
  }

  async function persistCleaning(
    cleaning: TomorrowCleaning,
    next: { cleanerId: string | null; time: string | null },
  ) {
    setSavingCleaningId(cleaning.id)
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
      patchCleaningLocal(cleaning.id, {
        cleanerName: data.data.cleanerName,
        scheduledFor: data.data.scheduledFor,
        time: data.data.time,
      })
    } catch {
      toast.error("Errore di rete")
    } finally {
      setSavingCleaningId(null)
    }
  }

  async function persistDelivery(
    delivery: TomorrowDelivery,
    next: { courierId: string | null },
  ) {
    setSavingDeliveryId(delivery.id)
    try {
      const res = await fetch(`/api/tomorrow/${delivery.id}/courier`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      })
      const data: {
        success: boolean
        data?: { courierName: string | null }
        error?: string
      } = await res.json().catch(() => ({ success: false }))
      if (!res.ok || !data.success || !data.data) {
        toast.error(data.error ?? "Errore durante il salvataggio")
        return
      }
      patchDeliveryLocal(delivery.id, { courierName: data.data.courierName })
    } catch {
      toast.error("Errore di rete")
    } finally {
      setSavingDeliveryId(null)
    }
  }

  function handleCleanerChange(cleaning: TomorrowCleaning, value: string) {
    const cleanerId = value === "" ? null : value
    patchCleaningLocal(cleaning.id, {
      cleanerId,
      cleanerName: cleanerId
        ? cleaners.find((cl) => cl.id === cleanerId)?.name ?? null
        : null,
    })
    void persistCleaning(cleaning, {
      cleanerId,
      time: cleaning.time || null,
    })
  }

  function handleTimeBlur(cleaning: TomorrowCleaning, value: string) {
    const time = value.trim()
    if (time !== "" && !TIME_RE.test(time)) {
      toast.error("Formato ora non valido (HH:MM)")
      return
    }
    if (time === cleaning.time) return
    patchCleaningLocal(cleaning.id, { time })
    void persistCleaning(cleaning, {
      cleanerId: cleaning.cleanerId,
      time: time || null,
    })
  }

  function handleCourierChange(delivery: TomorrowDelivery, value: string) {
    const courierId = value === "" ? null : value
    patchDeliveryLocal(delivery.id, {
      courierId,
      courierName: courierId
        ? couriers.find((c) => c.id === courierId)?.name ?? null
        : null,
    })
    void persistDelivery(delivery, { courierId })
  }

  async function handleConfirm() {
    setConfirming(true)
    try {
      const res = await fetch("/api/tomorrow/confirm", { method: "POST" })
      const data: {
        success: boolean
        error?: string
        data?: {
          cleanings: { notified: number; candidates: number } | null
          couriers: { notified: number; candidates: number } | null
        }
      } = await res.json().catch(() => ({ success: false }))
      if (!res.ok || !data.success) {
        toast.error(data.error ?? "Errore durante la conferma")
        return
      }
      const parts: string[] = []
      if (data.data?.cleanings) {
        parts.push(
          `Cleaner ${data.data.cleanings.notified}/${data.data.cleanings.candidates}`,
        )
      }
      if (data.data?.couriers) {
        parts.push(
          `Fattorini ${data.data.couriers.notified}/${data.data.couriers.candidates}`,
        )
      }
      toast.success(
        parts.length > 0
          ? `Notifiche inviate: ${parts.join(" · ")}`
          : "Notifiche inviate",
      )
      router.refresh()
    } catch {
      toast.error("Errore di rete")
    } finally {
      setConfirming(false)
    }
  }

  if (cleaningCount === 0 && deliveryCount === 0) {
    return (
      <Card className="p-12 text-center text-sm text-muted-foreground">
        Nessuna pulizia né consegna in programma per {dateLabel}.
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      {cleaningCount > 0 ? (
        <section className="space-y-3">
          <div className="flex items-center justify-between rounded-lg border border-border bg-card-muted px-4 py-3 text-sm">
            <span>
              🧹 <strong>{cleaningAssignedCount}</strong> / {cleaningCount}{" "}
              cleaning assegnate
            </span>
            {allCleaningsAssigned ? (
              <span className="text-emerald-600">Pronte per l&apos;invio</span>
            ) : (
              <span className="text-muted-foreground">
                Mancano {cleaningCount - cleaningAssignedCount}
              </span>
            )}
          </div>

          <div className="space-y-2">
            {cleanings.map((cleaning) => {
              const assigned = isCleaningAssigned(cleaning)
              const eligibleCleaners = cleaners.filter(
                (cl) =>
                  cleaning.zoneId === null ||
                  cl.zoneIds.includes(cleaning.zoneId),
              )
              const currentSelectable =
                cleaning.cleanerId &&
                !eligibleCleaners.some((cl) => cl.id === cleaning.cleanerId)
                  ? cleaners.find((cl) => cl.id === cleaning.cleanerId)
                  : null
              const saving = savingCleaningId === cleaning.id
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
                          {cleaning.zoneName
                            ? ` · ${cleaning.zoneName}`
                            : " · senza zona"}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <select
                        value={cleaning.cleanerId ?? ""}
                        onChange={(e) =>
                          handleCleanerChange(cleaning, e.target.value)
                        }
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
                        onBlur={(e) =>
                          handleTimeBlur(cleaning, e.target.value)
                        }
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
        </section>
      ) : null}

      {deliveryCount > 0 ? (
        <section className="space-y-3">
          <div className="flex items-center justify-between rounded-lg border border-border bg-card-muted px-4 py-3 text-sm">
            <span>
              🚚 <strong>{deliveryAssignedCount}</strong> / {deliveryCount}{" "}
              consegne assegnate
            </span>
            {allDeliveriesAssigned ? (
              <span className="text-emerald-600">Pronte per l&apos;invio</span>
            ) : (
              <span className="text-muted-foreground">
                Mancano {deliveryCount - deliveryAssignedCount}
              </span>
            )}
          </div>

          <div className="space-y-2">
            {deliveries.map((delivery) => {
              const assigned = isDeliveryAssigned(delivery)
              const saving = savingDeliveryId === delivery.id
              return (
                <Card key={delivery.id}>
                  <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
                    <div className="flex flex-1 items-start gap-3 md:items-center">
                      {assigned ? (
                        <CheckCircle2 className="size-5 shrink-0 text-emerald-600" />
                      ) : (
                        <Circle className="size-5 shrink-0 text-muted-foreground" />
                      )}
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          {delivery.apartmentName}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {delivery.apartmentAddress}
                          {delivery.zoneName
                            ? ` · ${delivery.zoneName}`
                            : " · senza zona"}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <select
                        value={delivery.courierId ?? ""}
                        onChange={(e) =>
                          handleCourierChange(delivery, e.target.value)
                        }
                        disabled={saving || couriers.length === 0}
                        className={cn(
                          "h-9 min-w-[200px] rounded-lg border border-border bg-card px-3 text-sm",
                          "focus:outline-none focus:ring-2 focus:ring-ring",
                          "disabled:cursor-not-allowed disabled:opacity-60",
                        )}
                      >
                        <option value="">Non assegnato</option>
                        {couriers.map((co) => (
                          <option key={co.id} value={co.id}>
                            {co.name}
                            {co.hasTelegram ? "" : " · ⚠️ no Telegram"}
                          </option>
                        ))}
                      </select>
                      {saving ? (
                        <Loader2 className="size-4 animate-spin text-muted-foreground" />
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </section>
      ) : null}

      <div className="sticky bottom-4 flex flex-col items-end">
        {totalAssigned > 0 && totalAssigned < cleaningCount + deliveryCount ? (
          <p className="mb-2 text-sm text-amber-600">
            ⚠️ Invierai a {totalAssigned} di {cleaningCount + deliveryCount}.
            Restano {cleaningCount + deliveryCount - totalAssigned} non
            assegnati: puoi tornare più tardi a completare gli altri.
          </p>
        ) : null}
        <Button
          type="button"
          onClick={handleConfirm}
          disabled={!canConfirm || confirming}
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
              Conferma e invia ({totalAssigned} di{" "}
              {cleaningCount + deliveryCount})
            </>
          )}
        </Button>
      </div>
    </div>
  )
}
