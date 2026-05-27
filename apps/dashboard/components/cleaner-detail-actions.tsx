"use client"

import { useState } from "react"
import { Pencil, Trash2 } from "lucide-react"

import { CleanerFormDialog } from "@/components/cleaner-form-dialog"
import { DeleteCleanerDialog } from "@/components/delete-cleaner-dialog"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { CleanerFormValues } from "@/lib/schemas/cleaner"

type Props = {
  cleanerId: string
  cleanerName: string
  zones: { id: string; name: string }[]
  initialValues: CleanerFormValues
  redirectAfterDelete?: string
}

export function CleanerDetailActions({
  cleanerId,
  cleanerName,
  zones,
  initialValues,
  redirectAfterDelete,
}: Props) {
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setEditOpen(true)}
        className={cn(buttonVariants({ variant: "default" }))}
      >
        <Pencil className="size-4" />
        Modifica
      </button>
      <button
        type="button"
        onClick={() => setDeleteOpen(true)}
        className={cn(buttonVariants({ variant: "destructive" }))}
      >
        <Trash2 className="size-4" />
        Elimina
      </button>

      <CleanerFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        mode="edit"
        cleanerId={cleanerId}
        zones={zones}
        initialValues={initialValues}
      />

      <DeleteCleanerDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        cleanerId={cleanerId}
        cleanerName={cleanerName}
        redirectAfter={redirectAfterDelete}
      />
    </div>
  )
}
