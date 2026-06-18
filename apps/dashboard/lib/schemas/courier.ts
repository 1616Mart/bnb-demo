import { z } from "zod"

export const courierSchema = z.object({
  name: z.string().trim().min(2, "Nome troppo corto"),
  phone: z
    .string()
    .trim()
    .regex(/^[\d\s+\-()]*$/, "Solo cifre, spazi, +, -, ()")
    .nullable()
    .optional(),
  active: z.boolean(),
})

export const courierPatchSchema = courierSchema.partial()

export type CourierFormValues = z.infer<typeof courierSchema>

export const EMPTY_COURIER: CourierFormValues = {
  name: "",
  phone: null,
  active: true,
}
