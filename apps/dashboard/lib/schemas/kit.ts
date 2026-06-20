import { z } from "zod"

/**
 * Linen types — must mirror the Prisma `LinenType` enum exactly. Kept as a
 * local string-literal tuple so this module (and the client editor that
 * imports it) does not need to pull in `@prisma/client`.
 */
export const LINEN_TYPES = [
  "LENZUOLO_MATRIMONIALE",
  "LENZUOLO_FRANCESE",
  "LENZUOLO_SINGOLO",
  "FEDERA",
  "COPRIPIUMINO_MATRIMONIALE",
  "COPRIPIUMINO_SINGOLO",
  "ASCIUGAMANO_DOCCIA",
  "ASCIUGAMANO_VISO",
  "ASCIUGAMANO_VISO_PICCOLO",
  "ASCIUGAMANO_BIDET",
  "SCENDIBAGNO",
  "TORCIONE_CUCINA",
  "CARTA_IGIENICA",
] as const

export type LinenType = (typeof LINEN_TYPES)[number]

export const LINEN_LABELS: Record<LinenType, string> = {
  LENZUOLO_MATRIMONIALE: "Lenzuolo matrimoniale",
  LENZUOLO_FRANCESE: "Lenzuolo francese",
  LENZUOLO_SINGOLO: "Lenzuolo singolo",
  FEDERA: "Federa",
  COPRIPIUMINO_MATRIMONIALE: "Copripiumino matrimoniale",
  COPRIPIUMINO_SINGOLO: "Copripiumino singolo",
  ASCIUGAMANO_DOCCIA: "Asciugamano doccia",
  ASCIUGAMANO_VISO: "Asciugamano viso",
  ASCIUGAMANO_VISO_PICCOLO: "Asciugamano viso piccolo",
  ASCIUGAMANO_BIDET: "Asciugamano bidet",
  SCENDIBAGNO: "Scendibagno",
  TORCIONE_CUCINA: "Torcione cucina",
  CARTA_IGIENICA: "Carta igienica",
}

export const kitItemSchema = z.object({
  linenType: z.enum(LINEN_TYPES),
  quantity: z.number().int().min(0).max(99),
})

export const kitUpdateSchema = z.object({
  items: z.array(kitItemSchema).max(LINEN_TYPES.length),
})

export type KitItemValue = z.infer<typeof kitItemSchema>
export type KitFormValues = z.infer<typeof kitUpdateSchema>

// === Voci biancheria custom (non enum) ===

export const customLinenItemSchema = z.object({
  name: z.string().trim().min(1).max(50),
  quantity: z.number().int().min(0).max(99),
})

export const customLinenUpdateSchema = z.object({
  items: z.array(customLinenItemSchema).max(50),
})

export const customLinenPatchSchema = z.object({
  quantity: z.number().int().min(0).max(99),
})

export type CustomLinenItemValue = z.infer<typeof customLinenItemSchema>

/** A persisted custom linen row sent to the editor. */
export type SerializedCustomLinenItem = {
  id: string
  name: string
  quantity: number
}

/** A row of the editor — always all 13 voci, missing rows pre-filled with 0. */
export type SerializedKitItem = {
  linenType: LinenType
  quantity: number
}

/** Build a complete 13-row baseline from a sparse list of present items. */
export function buildKitBaseline(
  present: Array<{ linenType: string; quantity: number }>,
): SerializedKitItem[] {
  const byType = new Map(
    present
      .filter((p): p is { linenType: LinenType; quantity: number } =>
        (LINEN_TYPES as readonly string[]).includes(p.linenType),
      )
      .map((p) => [p.linenType, p.quantity]),
  )
  return LINEN_TYPES.map((t) => ({
    linenType: t,
    quantity: byType.get(t) ?? 0,
  }))
}
