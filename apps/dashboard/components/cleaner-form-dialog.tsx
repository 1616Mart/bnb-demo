"use client"

import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import { CleanerForm } from "@/components/cleaner-form"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { CleanerFormValues } from "@/lib/schemas/cleaner"

type ZoneOption = { id: string; name: string }

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: "create" | "edit"
  cleanerId?: string
  zones: ZoneOption[]
  initialValues?: CleanerFormValues
}

export function CleanerFormDialog({
  open,
  onOpenChange,
  mode,
  cleanerId,
  zones,
  initialValues,
}: Props) {
  const [values, setValues] = useState<CleanerFormValues | undefined>(
    initialValues,
  )
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    if (mode !== "edit" || !cleanerId) {
      setValues(initialValues)
      return
    }
    if (initialValues) {
      setValues(initialValues)
      return
    }
    let cancelled = false
    setLoading(true)
    setValues(undefined)
    void fetch(`/api/cleaners/${cleanerId}`)
      .then(async (res) => {
        const data: {
          success: boolean
          data?: { values: CleanerFormValues }
          error?: string
        } = await res.json().catch(() => ({ success: false }))
        if (cancelled) return
        if (!res.ok || !data.success || !data.data) {
          toast.error(data.error ?? "Errore caricamento dati")
          onOpenChange(false)
          return
        }
        setValues(data.data.values)
      })
      .catch(() => {
        if (!cancelled) toast.error("Errore di rete")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, mode, cleanerId, initialValues, onOpenChange])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-7xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "Nuovo cleaner" : "Modifica cleaner"}
          </DialogTitle>
          <DialogDescription>
            Le modifiche vengono scritte su Airtable. Il sync ne propaga gli
            effetti nel DB entro pochi minuti.
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
            <Loader2 className="mr-2 size-4 animate-spin" />
            Caricamento dati…
          </div>
        ) : mode === "edit" && !values ? null : (
          <CleanerForm
            mode={mode}
            cleanerPrismaId={cleanerId}
            initialValues={values}
            zones={zones}
            onSuccess={() => onOpenChange(false)}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
