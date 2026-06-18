"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Save } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

type Props = {
  apartmentId: string
  initialRequires: boolean
  initialNotes: string | null
}

const NOTES_PLACEHOLDER =
  "Es: ospite trova chiavi al portinaio. Briefing su come funziona caldaia, climatizzatore, WiFi…"

function normNotes(s: string | null): string {
  return s ?? ""
}

export function CheckinEditor({
  apartmentId,
  initialRequires,
  initialNotes,
}: Props) {
  const router = useRouter()
  const [requiresBaseline, setRequiresBaseline] = useState(initialRequires)
  const [notesBaseline, setNotesBaseline] = useState(() =>
    normNotes(initialNotes),
  )
  const [requires, setRequires] = useState(initialRequires)
  const [notes, setNotes] = useState(() => normNotes(initialNotes))
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    setRequiresBaseline(initialRequires)
    setRequires(initialRequires)
    const n = normNotes(initialNotes)
    setNotesBaseline(n)
    setNotes(n)
  }, [initialRequires, initialNotes])

  const dirty = useMemo(
    () => requires !== requiresBaseline || notes !== notesBaseline,
    [requires, notes, requiresBaseline, notesBaseline],
  )

  function reset() {
    setRequires(requiresBaseline)
    setNotes(notesBaseline)
  }

  async function handleSave() {
    if (!dirty || submitting) return
    setSubmitting(true)
    try {
      const payload = {
        requiresInPersonCheckIn: requires,
        inPersonCheckInNotes: notes.trim().length === 0 ? null : notes,
      }
      const res = await fetch(`/api/apartments/${apartmentId}/checkin`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data: {
        success: boolean
        data?: {
          requiresInPersonCheckIn: boolean
          inPersonCheckInNotes: string | null
        }
        error?: string
      } = await res.json().catch(() => ({ success: false }))
      if (!res.ok || !data.success || !data.data) {
        toast.error(data.error ?? "Errore durante il salvataggio")
        return
      }
      setRequiresBaseline(data.data.requiresInPersonCheckIn)
      setRequires(data.data.requiresInPersonCheckIn)
      const n = normNotes(data.data.inPersonCheckInNotes)
      setNotesBaseline(n)
      setNotes(n)
      toast.success("Impostazioni check-in salvate")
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
          Impostazione di default per questo appartamento. Le singole
          prenotazioni possono fare override.
        </span>
        {dirty ? (
          <span className="font-medium text-amber-600">
            Modifiche non salvate
          </span>
        ) : null}
      </div>

      <label
        className={cn(
          "flex cursor-pointer items-start gap-3 rounded-md border bg-background p-3 text-sm",
          requires !== requiresBaseline && "border-amber-400 bg-amber-50/30",
        )}
      >
        <Checkbox
          checked={requires}
          onCheckedChange={(v) => setRequires(v === true)}
          className="mt-0.5"
        />
        <div className="space-y-0.5">
          <span className="font-medium">
            Richiede check-in di persona
          </span>
          <p className="text-xs text-muted-foreground">
            Quando attivo, qualcuno deve essere fisicamente presente per
            apertura porta, consegna chiavi, briefing ospite.
          </p>
        </div>
      </label>

      {requires ? (
        <div className="space-y-2">
          <Label htmlFor="checkin-notes" className="text-sm font-medium">
            Istruzioni check-in
          </Label>
          <Textarea
            id="checkin-notes"
            rows={6}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={NOTES_PLACEHOLDER}
            className={cn(
              "resize-y text-sm leading-6",
              notes !== notesBaseline && "border-amber-400 bg-amber-50/30",
            )}
          />
        </div>
      ) : null}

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
