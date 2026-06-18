"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Save } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

type Props = {
  apartmentId: string
  initialClean: string | null
  initialDirty: string | null
}

const CLEAN_PLACEHOLDER =
  "Es: nell'armadio della camera matrimoniale, ripiano centrale"
const DIRTY_PLACEHOLDER =
  "Es: cesto in bagno, oppure busta nera in lavanderia"

function norm(s: string | null): string {
  return s ?? ""
}

export function LinenLocationsEditor({
  apartmentId,
  initialClean,
  initialDirty,
}: Props) {
  const router = useRouter()
  const [cleanBaseline, setCleanBaseline] = useState(() => norm(initialClean))
  const [dirtyBaseline, setDirtyBaseline] = useState(() => norm(initialDirty))
  const [cleanValue, setCleanValue] = useState(() => norm(initialClean))
  const [dirtyValue, setDirtyValue] = useState(() => norm(initialDirty))
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const c = norm(initialClean)
    const d = norm(initialDirty)
    setCleanBaseline(c)
    setDirtyBaseline(d)
    setCleanValue(c)
    setDirtyValue(d)
  }, [initialClean, initialDirty])

  const cleanDirty = cleanValue !== cleanBaseline
  const dirtyDirty = dirtyValue !== dirtyBaseline
  const dirty = useMemo(
    () => cleanDirty || dirtyDirty,
    [cleanDirty, dirtyDirty],
  )

  function reset() {
    setCleanValue(cleanBaseline)
    setDirtyValue(dirtyBaseline)
  }

  async function handleSave() {
    if (!dirty || submitting) return
    setSubmitting(true)
    try {
      const payload = {
        cleanLinenLocation: cleanValue.trim().length === 0 ? null : cleanValue,
        dirtyLinenLocation: dirtyValue.trim().length === 0 ? null : dirtyValue,
      }
      const res = await fetch(
        `/api/apartments/${apartmentId}/linen-locations`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      )
      const data: {
        success: boolean
        data?: {
          cleanLinenLocation: string | null
          dirtyLinenLocation: string | null
          airtableSynced?: boolean
        }
        error?: string
      } = await res.json().catch(() => ({ success: false }))
      if (!res.ok || !data.success || !data.data) {
        toast.error(data.error ?? "Errore durante il salvataggio")
        return
      }
      const c = norm(data.data.cleanLinenLocation)
      const d = norm(data.data.dirtyLinenLocation)
      setCleanBaseline(c)
      setDirtyBaseline(d)
      setCleanValue(c)
      setDirtyValue(d)
      toast.success(
        data.data.airtableSynced === false
          ? "Salvato (Airtable non aggiornato — controlla colonne)"
          : "Posizioni biancheria salvate",
      )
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
          Visibile a tutti gli utenti dashboard e ai fattorini nel bot Telegram.
          Sincronizzato con Airtable.
        </span>
        {dirty ? (
          <span className="font-medium text-amber-600">
            Modifiche non salvate
          </span>
        ) : null}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label
            htmlFor="clean-linen-location"
            className="flex items-center gap-2 text-sm font-medium"
          >
            <span>🧺 Biancheria PULITA</span>
          </Label>
          <Textarea
            id="clean-linen-location"
            rows={6}
            value={cleanValue}
            onChange={(e) => setCleanValue(e.target.value)}
            placeholder={CLEAN_PLACEHOLDER}
            className={cn(
              "resize-y text-sm leading-6",
              cleanDirty && "border-amber-400 bg-amber-50/30",
            )}
          />
        </div>

        <div className="space-y-2">
          <Label
            htmlFor="dirty-linen-location"
            className="flex items-center gap-2 text-sm font-medium"
          >
            <span>🧺 Biancheria SPORCA</span>
          </Label>
          <Textarea
            id="dirty-linen-location"
            rows={6}
            value={dirtyValue}
            onChange={(e) => setDirtyValue(e.target.value)}
            placeholder={DIRTY_PLACEHOLDER}
            className={cn(
              "resize-y text-sm leading-6",
              dirtyDirty && "border-amber-400 bg-amber-50/30",
            )}
          />
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={reset}
          disabled={!dirty || submitting}
        >
          Annulla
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
              Salva
            </>
          )}
        </Button>
      </div>
    </div>
  )
}
