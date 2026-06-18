"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  EMPTY_ICAL_URL,
  ICAL_SOURCE_LABELS,
  ICAL_SOURCES,
  icalUrlSchema,
  type IcalSource,
  type IcalUrlFormValues,
  type SerializedIcalUrl,
} from "@/lib/schemas/ical-url"
import { cn } from "@/lib/utils"

type Props = {
  apartmentId: string
  initialIcals: SerializedIcalUrl[]
}

const SOURCE_BADGE_CLASS: Record<IcalSource, string> = {
  BOOKING: "bg-blue-100 text-blue-800",
  AIRBNB: "bg-rose-100 text-rose-800",
  GUESTY: "bg-sky-100 text-sky-800",
  KROSSBOOKING: "bg-teal-100 text-teal-800",
  LODGIFY: "bg-amber-100 text-amber-800",
  ALTRO: "bg-zinc-100 text-zinc-800",
}

function truncateMiddle(s: string, max = 50): string {
  if (s.length <= max) return s
  const keep = Math.floor((max - 1) / 2)
  return `${s.slice(0, keep)}…${s.slice(s.length - keep)}`
}

export function IcalList({ apartmentId, initialIcals }: Props) {
  const router = useRouter()
  const [icals, setIcals] = useState(initialIcals)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<SerializedIcalUrl | null>(null)
  const [deleting, setDeleting] = useState<SerializedIcalUrl | null>(null)

  function openCreate() {
    setEditing(null)
    setFormOpen(true)
  }

  function openEdit(feed: SerializedIcalUrl) {
    setEditing(feed)
    setFormOpen(true)
  }

  function handleSaved(saved: SerializedIcalUrl, mode: "create" | "edit") {
    setIcals((prev) => {
      if (mode === "create") return [...prev, saved]
      return prev.map((i) => (i.id === saved.id ? saved : i))
    })
    setFormOpen(false)
    setEditing(null)
    router.refresh()
  }

  async function handleConfirmDelete() {
    if (!deleting) return
    try {
      const res = await fetch(`/api/icals/${deleting.id}`, {
        method: "DELETE",
      })
      const data: { success: boolean; error?: string } = await res
        .json()
        .catch(() => ({ success: false }))
      if (!res.ok || !data.success) {
        toast.error(data.error ?? "Errore durante l'eliminazione")
        return
      }
      setIcals((prev) => prev.filter((i) => i.id !== deleting.id))
      toast.success("Feed eliminato")
      setDeleting(null)
      router.refresh()
    } catch {
      toast.error("Errore di rete")
    }
  }

  const sorted = [...icals].sort((a, b) => a.source.localeCompare(b.source))

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end">
        <Button type="button" size="sm" onClick={openCreate}>
          <Plus className="size-4" />
          Aggiungi feed
        </Button>
      </div>

      {sorted.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-card-muted px-4 py-8 text-center text-sm text-muted-foreground">
          Nessun feed iCal configurato. Clicca <strong>Aggiungi feed</strong>{" "}
          per inserirne uno.
        </p>
      ) : (
        <ul className="space-y-2">
          {sorted.map((feed) => (
            <li
              key={feed.id}
              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card-muted px-4 py-3"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={cn(
                    "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
                    SOURCE_BADGE_CLASS[feed.source],
                  )}
                >
                  {ICAL_SOURCE_LABELS[feed.source]}
                </span>
                {!feed.active ? (
                  <Badge variant="neutral">Disattivo</Badge>
                ) : null}
                <span
                  className="truncate text-xs text-muted-foreground"
                  title={feed.url}
                >
                  {truncateMiddle(feed.url, 50)}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <a
                  href={feed.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                  title="Apri URL in nuova scheda"
                >
                  <ExternalLink className="size-4" />
                </a>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => openEdit(feed)}
                  aria-label="Modifica feed"
                >
                  <Pencil className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setDeleting(feed)}
                  aria-label="Elimina feed"
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <IcalFormDialog
        key={editing?.id ?? "create"}
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) setEditing(null)
        }}
        apartmentId={apartmentId}
        existingSources={icals
          .filter((i) => i.id !== editing?.id)
          .map((i) => i.source)}
        editing={editing}
        onSaved={handleSaved}
      />

      <Dialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Eliminare feed?</DialogTitle>
            <DialogDescription>
              Il feed{" "}
              <strong>
                {deleting ? ICAL_SOURCE_LABELS[deleting.source] : ""}
              </strong>{" "}
              verrà eliminato definitivamente. I booking già importati restano,
              ma non saranno più aggiornati da questo feed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Annulla
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete}>
              <Trash2 className="size-4" />
              Elimina
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

type FormProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  apartmentId: string
  existingSources: IcalSource[]
  editing: SerializedIcalUrl | null
  onSaved: (saved: SerializedIcalUrl, mode: "create" | "edit") => void
}

function IcalFormDialog({
  open,
  onOpenChange,
  apartmentId,
  existingSources,
  editing,
  onSaved,
}: FormProps) {
  const isEdit = Boolean(editing)
  const [values, setValues] = useState<IcalUrlFormValues>(() =>
    editing
      ? { source: editing.source, url: editing.url, active: editing.active }
      : EMPTY_ICAL_URL,
  )
  const [submitting, setSubmitting] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<keyof IcalUrlFormValues, string>>>({})

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErrors({})
    const parsed = icalUrlSchema.safeParse(values)
    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors
      setErrors({
        source: fieldErrors.source?.[0],
        url: fieldErrors.url?.[0],
        active: fieldErrors.active?.[0],
      })
      return
    }

    setSubmitting(true)
    try {
      const res = isEdit
        ? await fetch(`/api/icals/${editing!.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(parsed.data),
          })
        : await fetch(`/api/apartments/${apartmentId}/icals`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(parsed.data),
          })
      const data: {
        success: boolean
        data?: SerializedIcalUrl
        error?: string
      } = await res.json().catch(() => ({ success: false }))
      if (!res.ok || !data.success || !data.data) {
        toast.error(data.error ?? "Errore durante il salvataggio")
        return
      }
      toast.success(isEdit ? "Feed aggiornato" : "Feed aggiunto")
      onSaved(data.data, isEdit ? "edit" : "create")
    } catch {
      toast.error("Errore di rete")
    } finally {
      setSubmitting(false)
    }
  }

  const sourceOptions = ICAL_SOURCES.filter(
    (s) => !existingSources.includes(s) || s === values.source,
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? "Modifica feed iCal" : "Nuovo feed iCal"}
          </DialogTitle>
          <DialogDescription>
            Il prossimo sync iCal (ogni 30 min) leggerà questo feed.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="ical-source">Source</Label>
            <Select
              value={values.source}
              onValueChange={(v) =>
                setValues((prev) => ({ ...prev, source: v as IcalSource }))
              }
            >
              <SelectTrigger id="ical-source">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sourceOptions.map((s) => (
                  <SelectItem key={s} value={s}>
                    {ICAL_SOURCE_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.source ? (
              <p className="text-xs text-destructive">{errors.source}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ical-url">URL</Label>
            <Input
              id="ical-url"
              type="url"
              placeholder="https://..."
              value={values.url}
              onChange={(e) =>
                setValues((prev) => ({ ...prev, url: e.target.value }))
              }
            />
            {errors.url ? (
              <p className="text-xs text-destructive">{errors.url}</p>
            ) : null}
          </div>

          <label className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm">
            <Checkbox
              checked={values.active}
              onCheckedChange={(v) =>
                setValues((prev) => ({ ...prev, active: v === true }))
              }
            />
            <span>Attivo (il sync leggerà questo feed)</span>
          </label>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Annulla
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Salvataggio…
                </>
              ) : isEdit ? (
                "Salva modifiche"
              ) : (
                "Crea feed"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
