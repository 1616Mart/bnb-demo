import { z } from "zod"

export const managerSchema = z.object({
  name: z.string().trim().min(2, "Nome troppo corto"),
  phone: z
    .string()
    .trim()
    .regex(/^[\d\s+\-()]*$/, "Solo cifre, spazi, +, -, ()")
    .nullable()
    .optional(),
  active: z.boolean(),
})

export type ManagerFormValues = z.infer<typeof managerSchema>

export const EMPTY_MANAGER: ManagerFormValues = {
  name: "",
  phone: null,
  active: true,
}
