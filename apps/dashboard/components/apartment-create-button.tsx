"use client"

import { useState } from "react"
import { Plus } from "lucide-react"

import { ApartmentFormDialog } from "@/components/apartment-form-dialog"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type Props = {
  hosts: { id: string; name: string }[]
  zones: { id: string; name: string }[]
}

export function ApartmentCreateButton({ hosts, zones }: Props) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(buttonVariants({ variant: "default" }))}
      >
        <Plus className="size-4" />
        Nuovo apt
      </button>
      <ApartmentFormDialog
        open={open}
        onOpenChange={setOpen}
        mode="create"
        hosts={hosts}
        zones={zones}
      />
    </>
  )
}
