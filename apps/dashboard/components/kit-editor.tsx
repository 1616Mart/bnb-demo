"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Plus, Save, X } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  LINEN_LABELS,
  LINEN_TYPES,
  type LinenType,
  type SerializedCustomLinenItem,
  type SerializedKitItem,
} from "@/lib/schemas/kit"
import { cn } from "@/lib/utils"

type Props = {
  apartmentId: string
  initialKit: SerializedKitItem[]
  initialCustom?: SerializedCustomLinenItem[]
}

type CustomRow = {
  /** Stable client key — the persisted id when known, else a synthetic key. */
  key: string
  name: string
  quantity: number
}

function toMap(items: SerializedKitItem[]): Record<LinenType, number> {
  const out: Partial<Record<LinenType, number>> = {}
  for (const i of items) out[i.linenType] = i.quantity
  for (const t of LINEN_TYPES) if (out[t] === undefined) out[t] = 0
  return out as Record<LinenType, number>
}

function toRows(items: SerializedCustomLinenItem[]): CustomRow[] {
  return items.map((i) => ({ key: i.id, name: i.name, quantity: i.quantity }))
}

/** Compare two custom sets by name → quantity (order-independent). */
function customDirty(rows: CustomRow[], baseline: CustomRow[]): boolean {
  if (rows.length !== baseline.length) return true
  const base = new Map(baseline.map((r) => [r.name, r.quantity]))
  for (const r of rows) {
    if (base.get(r.name) !== r.quantity) return true
  }
  return false
}

export function KitEditor({ apartmentId, initialKit, initialCustom = [] }: Props) {
  const router = useRouter()
  const [baseline, setBaseline] = useState(() => toMap(initialKit))
  const [values, setValues] = useState(() => toMap(initialKit))
  const [customBaseline, setCustomBaseline] = useState(() =>
    toRows(initialCustom),
  )
  const [customRows, setCustomRows] = useState(() => toRows(initialCustom))
  const [newName, setNewName] = useState("")
  const [newQty, setNewQty] = useState("1")
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const next = toMap(initialKit)
    setBaseline(next)
    setValues(next)
  }, [initialKit])

  useEffect(() => {
    const next = toRows(initialCustom)
    setCustomBaseline(next)
    setCustomRows(next)
  }, [initialCustom])

  const enumDirty = useMemo(
    () => LINEN_TYPES.some((t) => values[t] !== baseline[t]),
    [values, baseline],
  )
  const customIsDirty = useMemo(
    () => customDirty(customRows, customBaseline),
    [customRows, customBaseline],
  )
  const dirty = enumDirty || customIsDirty

  const presentCount = useMemo(
    () =>
      LINEN_TYPES.filter((t) => values[t] > 0).length +
      customRows.filter((r) => r.quantity > 0).length,
    [values, customRows],
  )

  function setQty(type: LinenType, raw: string) {
    const n = Number.parseInt(raw, 10)
    const clean = Number.isFinite(n) && n >= 0 ? Math.min(n, 99) : 0
    setValues((prev) => ({ ...prev, [type]: clean }))
  }

  function setCustomQty(key: string, raw: string) {
    const n = Number.parseInt(raw, 10)
    const clean = Number.isFinite(n) && n >= 0 ? Math.min(n, 99) : 0
    setCustomRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, quantity: clean } : r)),
    )
  }

  function removeCustom(key: string) {
    setCustomRows((prev) => prev.filter((r) => r.key !== key))
  }

  function addCustom() {
    const name = newName.trim()
    if (!name) {
      toast.error("Inserisci un nome per la voce")
      return
    }
    if (name.length > 50) {
      toast.error("Nome troppo lungo (max 50)")
      return
    }
    if (
      customRows.some((r) => r.name.toLowerCase() === name.toLowerCase())
    ) {
      toast.error("Esiste già una voce con questo nome")
      return
    }
    const n = Number.parseInt(newQty, 10)
    const quantity = Number.isFinite(n) && n >= 0 ? Math.min(n, 99) : 0
    setCustomRows((prev) => [
      ...prev,
      { key: `new-${name}-${prev.length}`, name, quantity },
    ])
    setNewName("")
    setNewQty("1")
  }

  function reset() {
    setValues(baseline)
    setCustomRows(customBaseline)
    setNewName("")
    setNewQty("1")
  }

  async function handleSave() {
    if (!dirty || submitting) return
    setSubmitting(true)
    try {
      const requests: Promise<void>[] = []

      if (enumDirty) {
        const items = LINEN_TYPES.map((t) => ({
          linenType: t,
          quantity: values[t],
        }))
        requests.push(
          fetch(`/api/apartments/${apartmentId}/kit`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items }),
          }).then(async (res) => {
            const data: { success: boolean; data?: SerializedKitItem[]; error?: string } =
              await res.json().catch(() => ({ success: false }))
            if (!res.ok || !data.success || !data.data) {
              throw new Error(data.error ?? "Errore salvataggio kit")
            }
            const next = toMap(data.data)
            setBaseline(next)
            setValues(next)
          }),
        )
      }

      if (customIsDirty) {
        const items = customRows.map((r) => ({
          name: r.name,
          quantity: r.quantity,
        }))
        requests.push(
          fetch(`/api/apartments/${apartmentId}/custom-linen`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items }),
          }).then(async (res) => {
            const data: {
              success: boolean
              data?: SerializedCustomLinenItem[]
              error?: string
            } = await res.json().catch(() => ({ success: false }))
            if (!res.ok || !data.success || !data.data) {
              throw new Error(data.error ?? "Errore salvataggio voci custom")
            }
            const next = toRows(data.data)
            setCustomBaseline(next)
            setCustomRows(next)
          }),
        )
      }

      await Promise.all(requests)
      toast.success("Kit biancheria salvato")
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Errore di rete")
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

      <div className="space-y-3 rounded-md border border-dashed border-border bg-muted/30 p-3">
        <div className="text-sm font-medium">Voci custom</div>
        {customRows.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Nessuna voce custom. Aggiungine una qui sotto (es. “Piumone
            invernale”).
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {customRows.map((row) => {
              const inputId = `custom-${row.key}`
              return (
                <div
                  key={row.key}
                  className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2"
                >
                  <Label
                    htmlFor={inputId}
                    className="flex-1 truncate text-sm font-normal"
                  >
                    {row.name}
                  </Label>
                  <Input
                    id={inputId}
                    type="number"
                    min={0}
                    max={99}
                    step={1}
                    inputMode="numeric"
                    value={row.quantity}
                    onChange={(e) => setCustomQty(row.key, e.target.value)}
                    onFocus={(e) => e.currentTarget.select()}
                    className="h-9 w-20 text-right"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-9 shrink-0 text-muted-foreground hover:text-destructive"
                    onClick={() => removeCustom(row.key)}
                    aria-label={`Rimuovi ${row.name}`}
                  >
                    <X className="size-4" />
                  </Button>
                </div>
              )
            })}
          </div>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1">
            <Label htmlFor="custom-new-name" className="text-xs font-normal">
              Nome voce
            </Label>
            <Input
              id="custom-new-name"
              value={newName}
              maxLength={50}
              placeholder="Es. Piumone invernale"
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  addCustom()
                }
              }}
              className="h-9"
            />
          </div>
          <div className="w-24 space-y-1">
            <Label htmlFor="custom-new-qty" className="text-xs font-normal">
              Qty
            </Label>
            <Input
              id="custom-new-qty"
              type="number"
              min={0}
              max={99}
              step={1}
              inputMode="numeric"
              value={newQty}
              onChange={(e) => setNewQty(e.target.value)}
              className="h-9 text-right"
            />
          </div>
          <Button type="button" variant="outline" onClick={addCustom}>
            <Plus className="size-4" />
            Aggiungi
          </Button>
        </div>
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
