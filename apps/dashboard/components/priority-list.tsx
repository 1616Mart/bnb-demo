"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { GripVertical, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"

export type PriorityItem = {
  id: string
  name: string
  address: string
  zoneName: string | null
  host: { name: string } | null
}

type Props = {
  initialItems: PriorityItem[]
}

const SAVE_DEBOUNCE_MS = 500

export function PriorityList({ initialItems }: Props) {
  const router = useRouter()
  const [items, setItems] = useState<PriorityItem[]>(initialItems)
  const [saving, setSaving] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingPayloadRef = useRef<PriorityItem[] | null>(null)

  useEffect(() => {
    setItems(initialItems)
  }, [initialItems])

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [])

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  async function persist(order: PriorityItem[]) {
    setSaving(true)
    try {
      const payload = {
        items: order.map((it, idx) => ({
          apartmentId: it.id,
          priority: idx + 1,
        })),
      }
      const res = await fetch("/api/apartments/priorities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data: { success: boolean; error?: string } = await res
        .json()
        .catch(() => ({ success: false }))
      if (!res.ok || !data.success) {
        toast.error(data.error ?? "Errore durante il salvataggio")
        return
      }
      router.refresh()
    } catch {
      toast.error("Errore di rete")
    } finally {
      setSaving(false)
    }
  }

  function scheduleSave(order: PriorityItem[]) {
    pendingPayloadRef.current = order
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      const payload = pendingPayloadRef.current
      pendingPayloadRef.current = null
      debounceRef.current = null
      if (payload) void persist(payload)
    }, SAVE_DEBOUNCE_MS)
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = items.findIndex((i) => i.id === active.id)
    const newIndex = items.findIndex((i) => i.id === over.id)
    if (oldIndex === -1 || newIndex === -1) return
    const next = arrayMove(items, oldIndex, newIndex)
    setItems(next)
    scheduleSave(next)
  }

  if (items.length === 0) {
    return (
      <Card className="p-12 text-center text-sm text-muted-foreground">
        Nessun appartamento attivo.
      </Card>
    )
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{items.length} appartamenti</span>
        {saving ? (
          <span className="inline-flex items-center gap-1.5">
            <Loader2 className="size-3 animate-spin" />
            Salvataggio…
          </span>
        ) : null}
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={items.map((i) => i.id)}
          strategy={verticalListSortingStrategy}
        >
          <ul className="space-y-1.5">
            {items.map((item, idx) => (
              <SortableRow key={item.id} item={item} position={idx + 1} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </div>
  )
}

function SortableRow({
  item,
  position,
}: {
  item: PriorityItem
  position: number
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cn(
        "flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 shadow-sm",
        isDragging && "z-10 scale-[1.01] shadow-lg",
      )}
    >
      <button
        type="button"
        aria-label="Trascina"
        className="-ml-1 cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-accent active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </button>

      <span className="w-10 shrink-0 text-right font-mono text-sm font-semibold text-muted-foreground">
        #{position}
      </span>

      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{item.name}</div>
        <div className="truncate text-xs text-muted-foreground">
          {item.address}
          {item.zoneName ? ` · ${item.zoneName}` : ""}
        </div>
        {item.host ? (
          <div className="truncate text-xs text-muted-foreground/70">
            🏠 {item.host.name}
          </div>
        ) : null}
      </div>
    </li>
  )
}
