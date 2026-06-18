"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  courierId: string
  courierName: string
}

export function DeleteCourierDialog({
  open,
  onOpenChange,
  courierId,
  courierName,
}: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)

  async function handleDelete() {
    setSubmitting(true)
    try {
      const res = await fetch(`/api/couriers/${courierId}`, {
        method: "DELETE",
      })
      const data: { success: boolean; error?: string } = await res
        .json()
        .catch(() => ({ success: false, error: "Risposta non valida" }))
      if (!res.ok || !data.success) {
        toast.error(data.error ?? "Errore durante l'eliminazione")
        setSubmitting(false)
        return
      }
      toast.success("Fattorino eliminato.")
      onOpenChange(false)
      router.refresh()
    } catch {
      toast.error("Errore di rete")
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Eliminare “{courierName}”?</DialogTitle>
          <DialogDescription>
            Il fattorino verrà eliminato definitivamente. Le consegne già
            assegnate restano, ma perderanno il riferimento al fattorino.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Annulla
          </Button>
          <Button
            variant="destructive"
            onClick={handleDelete}
            disabled={submitting}
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Eliminazione…
              </>
            ) : (
              <>
                <Trash2 className="size-4" />
                Elimina
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
