"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, RefreshCw } from "lucide-react"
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
  hostId: string
  hostName: string
  hasPin: boolean
}

export function HostRegeneratePinButton({ hostId, hostName, hasPin }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function handleRegenerate() {
    setSubmitting(true)
    try {
      const res = await fetch(`/api/hosts/${hostId}/regenerate-pin`, {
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
      setOpen(false)
      router.refresh()
    } catch {
      toast.error("Errore di rete")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
      >
        <RefreshCw className="size-4" />
        {hasPin ? "Rigenera PIN" : "Genera PIN"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {hasPin ? "Rigenerare PIN" : "Generare PIN"} per {hostName}?
            </DialogTitle>
            <DialogDescription>
              {hasPin
                ? "Verrà generato un nuovo PIN a 6 cifre e l'associazione Telegram esistente sarà rimossa. L'host dovrà inserire il nuovo PIN nel bot per riconnettersi."
                : "Verrà generato un PIN a 6 cifre. L'host potrà inserirlo nel bot Telegram per connettersi."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={submitting}
            >
              Annulla
            </Button>
            <Button onClick={handleRegenerate} disabled={submitting}>
              {submitting ? (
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
