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
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  apartmentSchema,
  EMPTY_APARTMENT,
  ICAL_LABELS,
  ICAL_SOURCES,
  LINEN_KEYS,
  LINEN_LABELS,
  type ApartmentFormValues,
} from "@/lib/schemas/apartment"

const NONE_ZONE = "__none__"

type HostOption = { id: string; name: string }
type ZoneOption = { id: string; name: string }

type Props = {
  mode: "create" | "edit"
  apartmentPrismaId?: string
  initialValues?: ApartmentFormValues
  hosts: HostOption[]
  zones: ZoneOption[]
  onSuccess?: () => void
  onCancel?: () => void
}

export function ApartmentForm({
  mode,
  apartmentPrismaId,
  initialValues,
  hosts,
  zones,
  onSuccess,
  onCancel,
}: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)

  const form = useForm<ApartmentFormValues>({
    resolver: zodResolver(apartmentSchema),
    defaultValues: initialValues ?? EMPTY_APARTMENT,
  })

  useEffect(() => {
    if (initialValues) form.reset(initialValues)
  }, [initialValues, form])

  async function onSubmit(values: ApartmentFormValues) {
    setSubmitting(true)
    try {
      const url =
        mode === "create"
          ? "/api/apartments"
          : `/api/apartments/${apartmentPrismaId}`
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
        mode === "create" ? "Appartamento creato" : "Appartamento aggiornato",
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
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-6"
      >
        <div className="grid max-w-full grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Informazioni base</CardTitle>
            <CardDescription>
              Dati anagrafici dell&apos;appartamento
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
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
              name="bnbCode"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Codice BnB</FormLabel>
                  <FormControl>
                    <Input placeholder="BNB 1" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="address"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>Indirizzo</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="hostId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Host</FormLabel>
                  <Select
                    onValueChange={field.onChange}
                    value={field.value ?? ""}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Seleziona host" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {hosts.map((h) => (
                        <SelectItem key={h.id} value={h.id}>
                          {h.name}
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
              name="zoneId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Zona</FormLabel>
                  <Select
                    onValueChange={(v) =>
                      field.onChange(v === NONE_ZONE ? null : v)
                    }
                    value={field.value ?? NONE_ZONE}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Seleziona zona" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value={NONE_ZONE}>Nessuna</SelectItem>
                      {zones.map((z) => (
                        <SelectItem key={z.id} value={z.id}>
                          {z.name}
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
              name="maxGuests"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Max ospiti</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min={1}
                      max={20}
                      {...field}
                      onChange={(e) =>
                        field.onChange(e.target.valueAsNumber || 0)
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="cleanerNotes"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>Note per cleaner</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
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
          </CardContent>
        </Card>

        <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Biancheria</CardTitle>
            <CardDescription>
              Quantità del kit standard per ogni tipo
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {LINEN_KEYS.map((key) => (
              <FormField
                key={key}
                control={form.control}
                name={`kit.${key}` as const}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{LINEN_LABELS[key]}</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        max={99}
                        {...field}
                        onChange={(e) =>
                          field.onChange(e.target.valueAsNumber || 0)
                        }
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Feed iCal</CardTitle>
            <CardDescription>
              URL dei calendari delle piattaforme
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {ICAL_SOURCES.map((src) => (
              <FormField
                key={src}
                control={form.control}
                name={`icalUrls.${src}` as const}
                render={({ field }) => (
                  <FormItem className="grid gap-1">
                    <FormLabel>{ICAL_LABELS[src]}</FormLabel>
                    <FormControl>
                      <Input
                        type="url"
                        placeholder="https://…"
                        {...field}
                        value={field.value ?? ""}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ))}
          </CardContent>
        </Card>
        </div>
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
              "Crea appartamento"
            ) : (
              "Salva modifiche"
            )}
          </Button>
        </div>
      </form>
    </Form>
  )
}
