"use client"

import { useState } from "react"
import { Plus } from "lucide-react"

import { CleanerFormDialog } from "@/components/cleaner-form-dialog"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type Props = {
  zones: { id: string; name: string }[]
}

export function CleanerCreateButton({ zones }: Props) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(buttonVariants({ variant: "default" }))}
      >
        <Plus className="size-4" />
        Nuovo cleaner
      </button>
      <CleanerFormDialog
        open={open}
        onOpenChange={setOpen}
        mode="create"
        zones={zones}
      />
    </>
  )
}
