"use client"

import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import { WarehouseForm } from "@/components/warehouse-form"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { WarehouseFormValues } from "@/lib/schemas/warehouse"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: "create" | "edit"
  warehouseId?: string
  initialValues?: WarehouseFormValues
}

export function WarehouseFormDialog({
  open,
  onOpenChange,
  mode,
  warehouseId,
  initialValues,
}: Props) {
  const [values, setValues] = useState<WarehouseFormValues | undefined>(
    initialValues,
  )
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    if (mode !== "edit" || !warehouseId) {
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
    void fetch(`/api/warehouse/${warehouseId}`)
      .then(async (res) => {
        const data: {
          success: boolean
          data?: { values: WarehouseFormValues }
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
  }, [open, mode, warehouseId, initialValues, onOpenChange])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "Nuovo magazziniere" : "Modifica magazziniere"}
          </DialogTitle>
          <DialogDescription>
            I magazzinieri sono gestiti direttamente da qui (non Airtable).
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
            <Loader2 className="mr-2 size-4 animate-spin" />
            Caricamento…
          </div>
        ) : mode === "edit" && !values ? null : (
          <WarehouseForm
            mode={mode}
            warehouseId={warehouseId}
            initialValues={values}
            onSuccess={() => onOpenChange(false)}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
