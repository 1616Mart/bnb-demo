"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, MoreHorizontal, RefreshCw } from "lucide-react"
import { toast } from "sonner"

import { CourierFormDialog } from "@/components/courier-form-dialog"
import { DeleteCourierDialog } from "@/components/delete-courier-dialog"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

type Props = {
  courierId: string
  courierName: string
  hasPin: boolean
}

export function CourierRowActions({ courierId, courierName, hasPin }: Props) {
  const router = useRouter()
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [pinOpen, setPinOpen] = useState(false)
  const [pinSubmitting, setPinSubmitting] = useState(false)

  async function handleRegenerate() {
    setPinSubmitting(true)
    try {
      const res = await fetch(`/api/couriers/${courierId}/regenerate-pin`, {
        method: "POST",
      })
      const data: {
        success: boolean
        data?: { pin: string }
        error?: string
      } = await res.json().catch(() => ({ success: false }))
      if (!res.ok || !data.success || !data.data) {
        toast.error(data.error ?? "Errore durante la rigenerazione")
        return
      }
      toast.success(`Nuovo PIN: ${data.data.pin}`)
      setPinOpen(false)
      router.refresh()
    } catch {
      toast.error("Errore di rete")
    } finally {
      setPinSubmitting(false)
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Azioni"
          className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setEditOpen(true)}>
            Modifica
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setPinOpen(true)}>
            {hasPin ? "Rigenera PIN" : "Genera PIN"}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onClick={() => setDeleteOpen(true)}
          >
            Elimina
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <CourierFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        mode="edit"
        courierId={courierId}
      />

      <DeleteCourierDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        courierId={courierId}
        courierName={courierName}
      />

      <Dialog open={pinOpen} onOpenChange={setPinOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {hasPin ? "Rigenerare PIN" : "Generare PIN"} per {courierName}?
            </DialogTitle>
            <DialogDescription>
              {hasPin
                ? "Verrà generato un nuovo PIN a 6 cifre e l'associazione Telegram esistente sarà rimossa. Il fattorino dovrà inserire il nuovo PIN nel bot."
                : "Verrà generato un PIN a 6 cifre. Il fattorino potrà inserirlo nel bot Telegram per connettersi."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setPinOpen(false)}
              disabled={pinSubmitting}
            >
              Annulla
            </Button>
            <Button onClick={handleRegenerate} disabled={pinSubmitting}>
              {pinSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Generazione…
                </>
              ) : (
                <>
                  <RefreshCw className="size-4" />
                  Conferma
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
