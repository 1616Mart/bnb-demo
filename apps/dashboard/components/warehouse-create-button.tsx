"use client"

import { useState } from "react"
import { Plus } from "lucide-react"

import { WarehouseFormDialog } from "@/components/warehouse-form-dialog"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function WarehouseCreateButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(buttonVariants({ variant: "default" }))}
      >
        <Plus className="size-4" />
        Nuovo magazziniere
      </button>
      <WarehouseFormDialog
        open={open}
        onOpenChange={setOpen}
        mode="create"
      />
    </>
  )
}
