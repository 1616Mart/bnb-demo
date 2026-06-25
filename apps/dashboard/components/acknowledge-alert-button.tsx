"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Check, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { buttonVariants } from "@/components/ui/button"
import { demoAction } from "@/lib/demo"
import { cn } from "@/lib/utils"

type Props = {
  alertId: string
}

export function AcknowledgeAlertButton({ alertId }: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)

  async function handle() {
    setSubmitting(true)
    demoAction()
    setSubmitting(false)
  }

  return (
    <button
      type="button"
      onClick={handle}
      disabled={submitting}
      className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
    >
      {submitting ? (
        <Loader2 className="size-4 animate-spin" />
      ) : (
        <Check className="size-4" />
      )}
      Segna risolto
    </button>
  )
}
