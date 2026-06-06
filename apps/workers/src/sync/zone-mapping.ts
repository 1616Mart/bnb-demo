/**
 * Mapping zone canoniche per il sync Airtable → Postgres.
 *
 * - 11 zone reali (CANONICAL_ZONES)
 * - ZONE_ALIASES copre refusi (es. "Basilio" su Cleaner, "basiglio" su Apartments)
 *   e varianti abbreviate ("paderno" → "Paderno Dugnano")
 * - CLEANER_ZONE_COLUMNS mappa le colonne checkbox della tabella Cleaner ai nomi canonici
 */

export const CANONICAL_ZONES = [
  "Milano",
  "Basiglio",
  "Paderno Dugnano",
  "Bovisio Masciago",
  "Rozzano",
  "Baggio",
  "Saronno",
  "Corsico",
  "Pero",
  "Monza",
  "Sesto San Giovanni",
] as const

export type CanonicalZone = (typeof CANONICAL_ZONES)[number]

/** Chiavi normalizzate (lowercase trim) → nome canonico. */
export const ZONE_ALIASES: Record<string, CanonicalZone> = {
  milano: "Milano",
  basilio: "Basiglio", // refuso colonna Cleaner
  basiglio: "Basiglio", // valore Apartments
  paderno: "Paderno Dugnano",
  "paderno dugnano": "Paderno Dugnano",
  bovisio: "Bovisio Masciago",
  "bovisio masciago": "Bovisio Masciago",
  rozzano: "Rozzano",
  baggio: "Baggio",
  saronno: "Saronno",
  corsico: "Corsico",
  pero: "Pero",
  monza: "Monza",
  "sesto san giovanni": "Sesto San Giovanni",
}

/** Normalizza un valore zona (es. dal campo Apartments.Zona) verso il nome canonico. */
export function canonicalizeZone(
  value: string | null | undefined,
): CanonicalZone | null {
  if (!value) return null
  const normalized = value.toLowerCase().trim()
  return ZONE_ALIASES[normalized] ?? null
}

/**
 * Colonne checkbox della tabella Cleaner su Airtable.
 * I nomi `airtableCol` sono quelli ESATTI come appaiono in Airtable,
 * inclusi i refusi (es. "Basilio" invece di "Basiglio").
 */
export const CLEANER_ZONE_COLUMNS: ReadonlyArray<{
  airtableCol: string
  canonical: CanonicalZone
}> = [
  { airtableCol: "Milano", canonical: "Milano" },
  { airtableCol: "Basilio", canonical: "Basiglio" }, // refuso Airtable
  { airtableCol: "Paderno", canonical: "Paderno Dugnano" },
  { airtableCol: "Bovisio", canonical: "Bovisio Masciago" },
  { airtableCol: "Rozzano", canonical: "Rozzano" },
  { airtableCol: "Baggio", canonical: "Baggio" },
  { airtableCol: "Saronno", canonical: "Saronno" },
  { airtableCol: "Corsico", canonical: "Corsico" },
  { airtableCol: "Pero", canonical: "Pero" },
  { airtableCol: "Monza", canonical: "Monza" },
  { airtableCol: "Sesto San Giovanni", canonical: "Sesto San Giovanni" },
]
