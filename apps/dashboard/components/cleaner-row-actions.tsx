"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { MoreHorizontal } from "lucide-react"

import { CleanerFormDialog } from "@/components/cleaner-form-dialog"
import { DeleteCleanerDialog } from "@/components/delete-cleaner-dialog"
import { buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

type Props = {
  cleanerId: string
  cleanerName: string
  zones: { id: string; name: string }[]
}

export function CleanerRowActions({ cleanerId, cleanerName, zones }: Props) {
  const router = useRouter()
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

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
          <DropdownMenuItem
            onSelect={() => router.push(`/cleaners/${cleanerId}`)}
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

      <CleanerFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        mode="edit"
        cleanerId={cleanerId}
        zones={zones}
      />

      <DeleteCleanerDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        cleanerId={cleanerId}
        cleanerName={cleanerName}
      />
    </>
  )
}
