"use client"

import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import { ApartmentForm } from "@/components/apartment-form"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { ApartmentFormValues } from "@/lib/schemas/apartment"

type HostOption = { id: string; name: string }
type ZoneOption = { id: string; name: string }

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: "create" | "edit"
  apartmentId?: string
  hosts: HostOption[]
  zones: ZoneOption[]
  initialValues?: ApartmentFormValues
}

export function ApartmentFormDialog({
  open,
  onOpenChange,
  mode,
  apartmentId,
  hosts,
  zones,
  initialValues,
}: Props) {
  const [values, setValues] = useState<ApartmentFormValues | undefined>(
    initialValues,
  )
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    if (mode !== "edit" || !apartmentId) {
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
    void fetch(`/api/apartments/${apartmentId}`)
      .then(async (res) => {
        const data: {
          success: boolean
          data?: { values: ApartmentFormValues }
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
  }, [open, mode, apartmentId, initialValues, onOpenChange])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {mode === "create"
              ? "Nuovo appartamento"
              : "Modifica appartamento"}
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
          <ApartmentForm
            mode={mode}
            apartmentPrismaId={apartmentId}
            initialValues={values}
            hosts={hosts}
            zones={zones}
            onSuccess={() => onOpenChange(false)}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
