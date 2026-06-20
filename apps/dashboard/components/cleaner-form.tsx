"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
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
  CLEANER_GROUP_LABELS,
  CLEANER_GROUPS,
  cleanerSchema,
  EMPTY_CLEANER,
  type CleanerFormValues,
} from "@/lib/schemas/cleaner"

type ZoneOption = { id: string; name: string }

type Props = {
  mode: "create" | "edit"
  cleanerPrismaId?: string
  initialValues?: CleanerFormValues
  zones: ZoneOption[]
  onSuccess?: () => void
  onCancel?: () => void
}

export function CleanerForm({
  mode,
  cleanerPrismaId,
  initialValues,
  zones,
  onSuccess,
  onCancel,
}: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)

  const form = useForm<CleanerFormValues>({
    resolver: zodResolver(cleanerSchema),
    defaultValues: initialValues ?? EMPTY_CLEANER,
  })

  useEffect(() => {
    if (initialValues) form.reset(initialValues)
  }, [initialValues, form])

  async function onSubmit(values: CleanerFormValues) {
    setSubmitting(true)
    try {
      const url =
        mode === "create"
          ? "/api/cleaners"
          : `/api/cleaners/${cleanerPrismaId}`
      const method = mode === "create" ? "POST" : "PATCH"

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      })
      const data: { success: boolean; error?: string } = await res
        .json()
        .catch(() => ({ success: false, error: "Risposta non valida" }))

      if (!res.ok || !data.success) {
        toast.error(data.error ?? "Errore durante il salvataggio")
        setSubmitting(false)
        return
      }

      toast.success(
        mode === "create"
          ? "Cleaner creato. Sarà visibile dopo il prossimo sync."
          : "Cleaner aggiornato. Sarà visibile dopo il prossimo sync.",
      )
      router.refresh()
      onSuccess?.()
    } catch {
      toast.error("Errore di rete")
      setSubmitting(false)
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <div className="grid max-w-full grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Informazioni</CardTitle>
              <CardDescription>Dati anagrafici del cleaner</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nome</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Telefono</FormLabel>
                    <FormControl>
                      <Input
                        type="tel"
                        placeholder="+39 …"
                        {...field}
                        value={field.value ?? ""}
                        onChange={(e) =>
                          field.onChange(
                            e.target.value.length === 0 ? null : e.target.value,
                          )
                        }
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="cleanerGroup"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Gruppo</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Seleziona gruppo" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {CLEANER_GROUPS.map((g) => (
                          <SelectItem key={g} value={g}>
                            {CLEANER_GROUP_LABELS[g]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="active"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Stato</FormLabel>
                    <FormControl>
                      <label className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-sm">
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={(v) => field.onChange(v === true)}
                        />
                        <span>Attivo</span>
                      </label>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Zone coperte</CardTitle>
              <CardDescription>
                Spunta le zone in cui questo cleaner può intervenire
              </CardDescription>
            </CardHeader>
            <CardContent>
              <FormField
                control={form.control}
                name="zoneIds"
                render={({ field }) => (
                  <FormItem>
                    <div className="grid max-h-[400px] gap-2 overflow-y-auto pr-1">
                      {zones.map((zone) => {
                        const checked = field.value.includes(zone.id)
                        return (
                          <Label
                            key={zone.id}
                            className="flex cursor-pointer items-center gap-2 rounded-md border bg-background px-3 py-2 font-normal"
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(v) => {
                                const isChecked = v === true
                                if (isChecked) {
                                  if (!checked) {
                                    field.onChange([...field.value, zone.id])
                                  }
                                } else {
                                  field.onChange(
                                    field.value.filter((id) => id !== zone.id),
                                  )
                                }
                              }}
                            />
                            <span>{zone.name}</span>
                          </Label>
                        )
                      })}
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>
        </div>

        <div className="flex justify-end gap-2">
          {onCancel ? (
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              disabled={submitting}
            >
              Annulla
            </Button>
          ) : null}
          <Button type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Salvataggio…
              </>
            ) : mode === "create" ? (
              "Crea cleaner"
            ) : (
              "Salva modifiche"
            )}
          </Button>
        </div>
      </form>
    </Form>
  )
}
