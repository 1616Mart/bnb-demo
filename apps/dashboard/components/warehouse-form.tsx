"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2 } from "lucide-react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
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
import {
  EMPTY_WAREHOUSE,
  warehouseSchema,
  type WarehouseFormValues,
} from "@/lib/schemas/warehouse"

type Props = {
  mode: "create" | "edit"
  warehouseId?: string
  initialValues?: WarehouseFormValues
  onSuccess?: () => void
  onCancel?: () => void
}

export function WarehouseForm({
  mode,
  warehouseId,
  initialValues,
  onSuccess,
  onCancel,
}: Props) {
  const router = useRouter()
  const [submitting, setSubmitting] = useState(false)

  const form = useForm<WarehouseFormValues>({
    resolver: zodResolver(warehouseSchema),
    defaultValues: initialValues ?? EMPTY_WAREHOUSE,
  })

  useEffect(() => {
    if (initialValues) form.reset(initialValues)
  }, [initialValues, form])

  async function onSubmit(values: WarehouseFormValues) {
    setSubmitting(true)
    try {
      const url =
        mode === "create"
          ? "/api/warehouse"
          : `/api/warehouse/${warehouseId}`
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
          ? "Magazziniere creato."
          : "Magazziniere aggiornato.",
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
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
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
          name="active"
          render={({ field }) => (
            <FormItem>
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

        <div className="flex justify-end gap-2 pt-2">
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
              "Crea magazziniere"
            ) : (
              "Salva modifiche"
            )}
          </Button>
        </div>
      </form>
    </Form>
  )
}
