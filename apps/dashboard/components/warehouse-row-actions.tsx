"use client"

import { useState } from "react"
import { MoreHorizontal } from "lucide-react"

import { DeleteWarehouseDialog } from "@/components/delete-warehouse-dialog"
import { WarehouseFormDialog } from "@/components/warehouse-form-dialog"
import { buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

type Props = {
  warehouseId: string
  warehouseName: string
}

export function WarehouseRowActions({ warehouseId, warehouseName }: Props) {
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

      <WarehouseFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        mode="edit"
        warehouseId={warehouseId}
      />
      <DeleteWarehouseDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        warehouseId={warehouseId}
        warehouseName={warehouseName}
      />
    </>
  )
}
