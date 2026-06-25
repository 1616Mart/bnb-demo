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
import { demoAction } from "@/lib/demo"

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
    demoAction()
    onOpenChange(false)
    setSubmitting(false)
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
