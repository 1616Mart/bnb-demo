import { z } from "zod"

export const warehouseSchema = z.object({
  name: z.string().trim().min(2, "Nome troppo corto"),
  phone: z
    .string()
    .trim()
    .regex(/^[\d\s+\-()]*$/, "Solo cifre, spazi, +, -, ()")
    .nullable()
    .optional(),
  active: z.boolean(),
})

export type WarehouseFormValues = z.infer<typeof warehouseSchema>

export const EMPTY_WAREHOUSE: WarehouseFormValues = {
  name: "",
  phone: null,
  active: true,
}
