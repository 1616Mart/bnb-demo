"use client"

import { useState } from "react"
import { Plus } from "lucide-react"

import { ManagerFormDialog } from "@/components/manager-form-dialog"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function ManagerCreateButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(buttonVariants({ variant: "default" }))}
      >
        <Plus className="size-4" />
        Nuovo manager
      </button>
      <ManagerFormDialog open={open} onOpenChange={setOpen} mode="create" />
    </>
  )
}
