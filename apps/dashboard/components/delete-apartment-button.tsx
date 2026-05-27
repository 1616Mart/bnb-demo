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
  apartmentId: string
  apartmentName: string
  redirectAfter?: string
}

export function DeleteApartmentDialog({
  open,
  onOpenChange,
  apartmentId,
  apartmentName,
  redirectAfter,
}: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)

  async function handleDelete() {
    setSubmitting(true)
    try {
      const res = await fetch(`/api/apartments/${apartmentId}`, {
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
      toast.success("Appartamento archiviato su Airtable.")
      onOpenChange(false)
      if (redirectAfter) {
        router.push(redirectAfter)
      } else {
        router.refresh()
      }
    } catch {
      toast.error("Errore di rete")
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Archiviare “{apartmentName}”?</DialogTitle>
          <DialogDescription>
            L&apos;appartamento verrà segnato come <strong>Archived</strong> su
            Airtable. Non viene eliminato definitivamente. Per ripristinarlo,
            modifica manualmente il campo Status su Airtable.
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
