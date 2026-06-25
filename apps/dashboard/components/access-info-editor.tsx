"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Save } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { demoAction } from "@/lib/demo"
import { cn } from "@/lib/utils"

type Props = {
  apartmentId: string
  initialAccessInfo: string | null
}

const PLACEHOLDER = `Esempio:
- Codice keypad porta: 1234
- Chiavi nel cassetto della cassetta postale 3B
- Ascensore: piano 4 - codice 8888
- Codice WiFi: ...`

function normalize(s: string | null): string {
  return s ?? ""
}

export function AccessInfoEditor({ apartmentId, initialAccessInfo }: Props) {
  const router = useRouter()
  const [baseline, setBaseline] = useState(() => normalize(initialAccessInfo))
  const [value, setValue] = useState(() => normalize(initialAccessInfo))
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    const next = normalize(initialAccessInfo)
    setBaseline(next)
    setValue(next)
  }, [initialAccessInfo])

  const dirty = useMemo(() => value !== baseline, [value, baseline])

  function reset() {
    setValue(baseline)
  }

  async function handleSave() {
    if (!dirty || submitting) return
    setSubmitting(true)
    demoAction()
    setSubmitting(false)
  }

  const isEmpty = baseline.trim().length === 0

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {isEmpty
            ? "Nessuna info di accesso configurata."
            : "Visibile a tutti gli utenti dashboard e al bot Fattorino."}
        </span>
        {dirty ? (
          <span className="font-medium text-amber-600">
            Modifiche non salvate
          </span>
        ) : null}
      </div>

      <Textarea
        rows={8}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={PLACEHOLDER}
        className={cn(
          "resize-y font-mono text-sm leading-6",
          dirty && "border-amber-400 bg-amber-50/30",
        )}
      />

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={reset}
          disabled={!dirty || submitting}
        >
          Annulla
        </Button>
        <Button type="button" onClick={handleSave} disabled={!dirty || submitting}>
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
