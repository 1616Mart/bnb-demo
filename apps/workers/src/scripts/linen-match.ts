import { LinenType } from "@bnb-ops/db"

/** Mapping colonne CSV/Airtable → enum LinenType. Comune a tutti gli importer. */
export const COLUMN_TO_LINEN: Record<string, LinenType> = {
  Piccolo: LinenType.ASCIUGAMANO_VISO_PICCOLO,
  Viso: LinenType.ASCIUGAMANO_VISO,
  Tappeto: LinenType.SCENDIBAGNO,
  Doccia: LinenType.ASCIUGAMANO_DOCCIA,
  "Lenz. matrim.": LinenType.LENZUOLO_MATRIMONIALE,
  "Lenz. francese": LinenType.LENZUOLO_FRANCESE,
  "Lenz. singole": LinenType.LENZUOLO_SINGOLO,
  Federe: LinenType.FEDERA,
  "Sacco matrim.": LinenType.COPRIPIUMINO_MATRIMONIALE,
  "Sacco singole": LinenType.COPRIPIUMINO_SINGOLO,
  "Carta igienica": LinenType.CARTA_IGIENICA,
}

export type AptRow = { id: string; name: string }

export type MatchMethod = "exact" | "normalized" | "contains"

export type MatchHit = {
  apt: AptRow
  method: MatchMethod
}

export type MatchResult =
  | { kind: "match"; hit: MatchHit }
  | { kind: "ambiguous"; candidates: AptRow[] }
  | { kind: "none" }

export function normalize(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/^via\s+/i, "")
    .replace(/^viale\s+/i, "")
    .replace(/^vía\s+/i, "")
    .replace(/^corso\s+/i, "")
    .replace(/^alzaia\s+/i, "")
    .replace(/^piazza\s+/i, "")
    .replace(/^vicolo\s+/i, "")
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

export function buildIndexes(apartments: AptRow[]): {
  byExact: Map<string, AptRow>
  byNormalized: Map<string, AptRow>
} {
  const byExact = new Map<string, AptRow>()
  const byNormalized = new Map<string, AptRow>()
  for (const a of apartments) {
    byExact.set(a.name.trim().toLowerCase(), a)
    const n = normalize(a.name)
    if (n.length > 0 && !byNormalized.has(n)) byNormalized.set(n, a)
  }
  return { byExact, byNormalized }
}

/**
 * 3-level match: exact → normalized → contains bidirectional.
 * Per il contains, richiede shorter normalized name >= 4 char e match unico.
 */
export function findApartment(
  rawName: string,
  apartments: AptRow[],
  byExact: Map<string, AptRow>,
  byNormalized: Map<string, AptRow>,
): MatchResult {
  const exact = byExact.get(rawName.trim().toLowerCase())
  if (exact) return { kind: "match", hit: { apt: exact, method: "exact" } }

  const csvNorm = normalize(rawName)
  if (csvNorm.length === 0) return { kind: "none" }

  const norm = byNormalized.get(csvNorm)
  if (norm) return { kind: "match", hit: { apt: norm, method: "normalized" } }

  const candidates: AptRow[] = []
  for (const apt of apartments) {
    const aptNorm = normalize(apt.name)
    if (aptNorm.length === 0) continue
    const shorter = csvNorm.length < aptNorm.length ? csvNorm : aptNorm
    if (shorter.length < 4) continue
    if (csvNorm.includes(aptNorm) || aptNorm.includes(csvNorm)) {
      candidates.push(apt)
    }
  }
  if (candidates.length === 1) {
    return { kind: "match", hit: { apt: candidates[0], method: "contains" } }
  }
  if (candidates.length > 1) {
    return { kind: "ambiguous", candidates }
  }
  return { kind: "none" }
}
