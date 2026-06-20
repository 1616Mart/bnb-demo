"use client"

import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import { CourierForm } from "@/components/courier-form"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { CourierFormValues } from "@/lib/schemas/courier"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: "create" | "edit"
  courierId?: string
  initialValues?: CourierFormValues
}

export function CourierFormDialog({
  open,
  onOpenChange,
  mode,
  courierId,
  initialValues,
}: Props) {
  const [values, setValues] = useState<CourierFormValues | undefined>(
    initialValues,
  )
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    if (mode !== "edit" || !courierId) {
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
    void fetch(`/api/couriers/${courierId}`)
      .then(async (res) => {
        const data: {
          success: boolean
          data?: { values: CourierFormValues }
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
  }, [open, mode, courierId, initialValues, onOpenChange])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "Nuovo fattorino" : "Modifica fattorino"}
          </DialogTitle>
          <DialogDescription>
            I fattorini ricevono le consegne via Telegram dopo il login con PIN.
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
            <Loader2 className="mr-2 size-4 animate-spin" />
            Caricamento…
          </div>
        ) : mode === "edit" && !values ? null : (
          <CourierForm
            mode={mode}
            courierId={courierId}
            initialValues={values}
            onSuccess={() => onOpenChange(false)}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
