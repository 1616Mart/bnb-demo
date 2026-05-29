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
  managerId: string
  managerName: string
}

export function DeleteManagerDialog({
  open,
  onOpenChange,
  managerId,
  managerName,
}: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)

  async function handleDelete() {
    setSubmitting(true)
    try {
      const res = await fetch(`/api/managers/${managerId}`, {
        method: "DELETE",
      })
      const data: { success: boolean; error?: string } = await res
        .json()
        .catch(() => ({ success: false, error: "Risposta non valida" }))
      if (!res.ok || !data.success) {
        toast.error(data.error ?? "Errore durante l'archiviazione")
        setSubmitting(false)
        return
      }
      toast.success("Manager archiviato.")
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
          <DialogTitle>Archiviare “{managerName}”?</DialogTitle>
          <DialogDescription>
            Il manager verrà disattivato (active=false). Non riceverà più alert
            su Telegram.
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
                Archiviazione…
              </>
            ) : (
              <>
                <Trash2 className="size-4" />
                Archivia
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
