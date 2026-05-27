"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { MoreHorizontal } from "lucide-react"

import { ApartmentFormDialog } from "@/components/apartment-form-dialog"
import { DeleteApartmentDialog } from "@/components/delete-apartment-button"
import { buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

type Props = {
  apartmentId: string
  apartmentName: string
  hosts: { id: string; name: string }[]
  zones: { id: string; name: string }[]
}

export function ApartmentRowActions({
  apartmentId,
  apartmentName,
  hosts,
  zones,
}: Props) {
  const router = useRouter()
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Azioni"
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon" }),
          )}
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onSelect={() => router.push(`/apartments/${apartmentId}`)}
          >
            Vedi dettaglio
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setEditOpen(true)}>
            Modifica
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={() => setDeleteOpen(true)}
          >
            Elimina
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ApartmentFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        mode="edit"
        apartmentId={apartmentId}
        hosts={hosts}
        zones={zones}
      />

      <DeleteApartmentDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        apartmentId={apartmentId}
        apartmentName={apartmentName}
      />
    </>
  )
}
