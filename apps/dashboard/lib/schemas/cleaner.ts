import { z } from "zod"

export const CLEANER_GROUPS = ["CONTRATTI", "BLACK"] as const
export type CleanerGroup = (typeof CLEANER_GROUPS)[number]

export const CLEANER_GROUP_LABELS: Record<CleanerGroup, string> = {
  CONTRATTI: "Contratti",
  BLACK: "Black",
}

export const cleanerSchema = z.object({
  name: z.string().trim().min(2, "Nome troppo corto"),
  phone: z
    .string()
    .trim()
    .regex(/^[\d\s+\-()]*$/, "Solo cifre, spazi, +, -, ()")
    .nullable()
    .optional(),
  cleanerGroup: z.enum(CLEANER_GROUPS),
  active: z.boolean(),
  zoneIds: z.array(z.string()),
})

export type CleanerFormValues = z.infer<typeof cleanerSchema>

export const EMPTY_CLEANER: CleanerFormValues = {
  name: "",
  phone: null,
  cleanerGroup: "CONTRATTI",
  active: true,
  zoneIds: [],
}
