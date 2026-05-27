"use client"

import { useState } from "react"
import { Pencil, Trash2 } from "lucide-react"

import { ApartmentFormDialog } from "@/components/apartment-form-dialog"
import { DeleteApartmentDialog } from "@/components/delete-apartment-button"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { ApartmentFormValues } from "@/lib/schemas/apartment"

type Props = {
  apartmentId: string
  apartmentName: string
  hosts: { id: string; name: string }[]
  zones: { id: string; name: string }[]
  initialValues: ApartmentFormValues
  redirectAfterDelete?: string
}

export function ApartmentDetailActions({
  apartmentId,
  apartmentName,
  hosts,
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

      <ApartmentFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        mode="edit"
        apartmentId={apartmentId}
        hosts={hosts}
        zones={zones}
        initialValues={initialValues}
      />

      <DeleteApartmentDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        apartmentId={apartmentId}
        apartmentName={apartmentName}
        redirectAfter={redirectAfterDelete}
      />
    </div>
  )
}
