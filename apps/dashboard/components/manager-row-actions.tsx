"use client"

import { useState } from "react"
import { MoreHorizontal } from "lucide-react"

import { DeleteManagerDialog } from "@/components/delete-manager-dialog"
import { ManagerFormDialog } from "@/components/manager-form-dialog"
import { buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

type Props = {
  managerId: string
  managerName: string
}

export function ManagerRowActions({ managerId, managerName }: Props) {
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
          <DropdownMenuItem onSelect={() => setEditOpen(true)}>
            Modifica
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onSelect={() => setDeleteOpen(true)}
          >
            Archivia
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ManagerFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        mode="edit"
        managerId={managerId}
      />
      <DeleteManagerDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        managerId={managerId}
        managerName={managerName}
      />
    </>
  )
}
