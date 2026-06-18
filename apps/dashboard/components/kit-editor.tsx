"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Save } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  LINEN_LABELS,
  LINEN_TYPES,
  type LinenType,
  type SerializedKitItem,
} from "@/lib/schemas/kit"
import { cn } from "@/lib/utils"

type Props = {
  apartmentId: string
  initialKit: SerializedKitItem[]
}

function toMap(items: SerializedKitItem[]): Record<LinenType, number> {
  const out: Partial<Record<LinenType, number>> = {}
  for (const i of items) out[i.linenType] = i.quantity
  for (const t of LINEN_TYPES) if (out[t] === undefined) out[t] = 0
  return out as Record<LinenType, number>
}

export function KitEditor({ apartmentId, initialKit }: Props) {
  const router = useRouter()
  const [baseline, setBaseline] = useState(() => toMap(initialKit))
  const [values, setValues] = useState(() => toMap(initialKit))
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const next = toMap(initialKit)
    setBaseline(next)
    setValues(next)
  }, [initialKit])

  const dirty = useMemo(
    () => LINEN_TYPES.some((t) => values[t] !== baseline[t]),
    [values, baseline],
  )

  const presentCount = useMemo(
    () => LINEN_TYPES.filter((t) => values[t] > 0).length,
    [values],
  )

  function setQty(type: LinenType, raw: string) {
    const n = Number.parseInt(raw, 10)
    const clean = Number.isFinite(n) && n >= 0 ? Math.min(n, 99) : 0
    setValues((prev) => ({ ...prev, [type]: clean }))
  }

  function reset() {
    setValues(baseline)
  }

  async function handleSave() {
    if (!dirty || submitting) return
    setSubmitting(true)
    try {
      const items = LINEN_TYPES.map((t) => ({
        linenType: t,
        quantity: values[t],
      }))
      const res = await fetch(`/api/apartments/${apartmentId}/kit`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      })
      const data: {
        success: boolean
        data?: SerializedKitItem[]
        error?: string
      } = await res.json().catch(() => ({ success: false }))
      if (!res.ok || !data.success || !data.data) {
        toast.error(data.error ?? "Errore durante il salvataggio")
        return
      }
      const next = toMap(data.data)
      setBaseline(next)
      setValues(next)
      toast.success("Kit biancheria salvato")
      router.refresh()
    } catch {
      toast.error("Errore di rete")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {presentCount} voc{presentCount === 1 ? "e" : "i"} nel kit · imposta 0
          per rimuovere
        </span>
        {dirty ? (
          <span className="font-medium text-amber-600">
            Modifiche non salvate
          </span>
        ) : null}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {LINEN_TYPES.map((type) => {
          const qty = values[type]
          const changed = qty !== baseline[type]
          const inputId = `kit-${type}`
          return (
            <div
              key={type}
              className={cn(
                "flex items-center justify-between gap-3 rounded-md border border-border bg-card px-3 py-2",
                changed && "border-amber-400 bg-amber-50/50",
              )}
            >
              <Label
                htmlFor={inputId}
                className={cn(
                  "flex-1 truncate text-sm font-normal",
                  qty === 0 && !changed && "text-muted-foreground",
                )}
              >
                {LINEN_LABELS[type]}
              </Label>
              <Input
                id={inputId}
                type="number"
                min={0}
                max={99}
                step={1}
                inputMode="numeric"
                value={qty}
                onChange={(e) => setQty(type, e.target.value)}
                onFocus={(e) => e.currentTarget.select()}
                className="h-9 w-20 text-right"
              />
            </div>
          )
        })}
      </div>

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={reset}
          disabled={!dirty || submitting}
        >
          Annulla modifiche
        </Button>
        <Button
          type="button"
          onClick={handleSave}
          disabled={!dirty || submitting}
        >
          {submitting ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Salvataggio…
            </>
          ) : (
            <>
              <Save className="size-4" />
              Salva modifiche
            </>
          )}
        </Button>
      </div>
    </div>
  )
}
