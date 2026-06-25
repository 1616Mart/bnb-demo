import Airtable, { type FieldSet, type Record as AirtableRecord } from "airtable"

import {
  ICAL_SOURCES,
  LINEN_KEYS,
  type IcalSourceKey,
  type LinenKey,
} from "@/lib/schemas/apartment"
import type { CleanerGroup } from "@/lib/schemas/cleaner"

type AirtableEnv = {
  token: string
  baseId: string
  apartmentsTable: string
  cleanersTable: string
}

function readEnv(): AirtableEnv {
  // VERSIONE DEMO STATICA: nessuna integrazione Airtable reale. Le scritture
  // sono disattivate lato client (mostrano un toast), quindi queste funzioni
  // non vengono mai invocate. Usiamo valori dummy come fallback per evitare
  // qualsiasi dipendenza hard da variabili d'ambiente.
  return {
    token: process.env.AIRTABLE_TOKEN ?? "demo",
    baseId: process.env.AIRTABLE_BASE_ID ?? "demo",
    apartmentsTable: process.env.AIRTABLE_TABLE_APARTMENTS ?? "demo",
    cleanersTable: process.env.AIRTABLE_TABLE_CLEANERS ?? "demo",
  }
}

let cachedBase: ReturnType<Airtable["base"]> | null = null
let cachedEnv: AirtableEnv | null = null

function getBase() {
  if (!cachedBase || !cachedEnv) {
    cachedEnv = readEnv()
    cachedBase = new Airtable({ apiKey: cachedEnv.token }).base(cachedEnv.baseId)
  }
  return { base: cachedBase, env: cachedEnv }
}

export type ApartmentFields = Partial<FieldSet>

export const LINEN_AIRTABLE_COLUMN: Record<LinenKey, string> = {
  LENZUOLO_MATRIMONIALE: "Lenz. Matrim. 240x300",
  LENZUOLO_FRANCESE: "Lenz. Francese 180x200",
  LENZUOLO_SINGOLO: "Lenz. Singolo 160x300",
  FEDERA: "Federa 180x200",
  COPRIPIUMINO_MATRIMONIALE: "Copripiumino Matrim.",
  COPRIPIUMINO_SINGOLO: "Copripiumino Singolo",
  ASCIUGAMANO_DOCCIA: "Asciug. Doccia 100x150",
  ASCIUGAMANO_VISO: "Asciug. Viso 60x100",
  ASCIUGAMANO_VISO_PICCOLO: "Asciug. Viso Piccolo",
  ASCIUGAMANO_BIDET: "Asciug. Bidet 40x60",
  SCENDIBAGNO: "Scendibagno 50x70",
  TORCIONE_CUCINA: "Torcioni Cucina",
  CARTA_IGIENICA: "Carta Igienica",
}

export const ICAL_AIRTABLE_COLUMN: Record<IcalSourceKey, string> = {
  BOOKING: "ical booking",
  GUESTY: "ical guesty",
  AIRBNB: "ical airbnb",
  KROSSBOOKING: "ical krossbooking",
  LODGIFY: "ical lodgify",
}

/**
 * Colonne Airtable per le posizioni della biancheria. DEVONO esistere sulla
 * tabella Apartments con questi nomi esatti (tipo Long text) — il write-back
 * fallisce silenziosamente (via updateApartmentOnAirtable) se mancanti.
 */
export const LINEN_LOCATION_AIRTABLE_COLUMN = {
  clean: "Biancheria Pulita Posizione",
  dirty: "Biancheria Sporca Posizione",
} as const

export type ApartmentPayload = {
  name: string
  address: string
  bnbCode: string
  cleanerNotes?: string | null
  hostName: string
  hostEmail?: string | null
  hostPhone?: string | null
  zoneName?: string | null
  kit: Record<LinenKey, number>
  icalUrls: Record<IcalSourceKey, string>
}

export function buildAirtableFields(p: ApartmentPayload): ApartmentFields {
  const fields: ApartmentFields = {
    Indirizzo: p.address,
    Cliente: p.hostName,
    BnB: p.bnbCode,
  }
  if (p.hostEmail != null) fields.Email = p.hostEmail
  if (p.hostPhone != null) fields.Telefono = p.hostPhone
  if (p.zoneName != null) fields.Zona = p.zoneName
  if (p.cleanerNotes != null) fields.Note = p.cleanerNotes

  for (const key of LINEN_KEYS) {
    fields[LINEN_AIRTABLE_COLUMN[key]] = p.kit[key]
  }
  for (const key of ICAL_SOURCES) {
    const value = p.icalUrls[key]
    fields[ICAL_AIRTABLE_COLUMN[key]] = value.length > 0 ? value : ""
  }
  return fields
}

export async function updateApartment(
  airtableId: string,
  fields: ApartmentFields,
): Promise<AirtableRecord<FieldSet>> {
  const { base, env } = getBase()
  return base(env.apartmentsTable).update(airtableId, fields, { typecast: true })
}

export async function createApartment(
  fields: ApartmentFields,
): Promise<AirtableRecord<FieldSet>> {
  const { base, env } = getBase()
  return base(env.apartmentsTable).create(fields, { typecast: true })
}

/**
 * "Archivia" un appartamento valorizzando la colonna Airtable "Status" = "Archived".
 * Richiede che la base Airtable abbia una colonna single-select chiamata "Status" con
 * almeno l'opzione "Archived". Se la colonna non esiste, Airtable risponderà 422.
 */
export async function archiveApartment(
  airtableId: string,
): Promise<AirtableRecord<FieldSet>> {
  const { base, env } = getBase()
  return base(env.apartmentsTable).update(
    airtableId,
    { Status: "Archived" },
    { typecast: true },
  )
}

// === Best-effort wrappers ===
// Postgres è source of truth; Airtable è specchio: ogni write può fallire senza
// bloccare la response. Loggano warning e ritornano `null`/`false` su errore.

export async function createApartmentOnAirtable(
  fields: ApartmentFields,
): Promise<{ airtableId: string } | null> {
  try {
    const record = await createApartment(fields)
    return { airtableId: record.id }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.warn("[airtable] createApartment failed:", message)
    return null
  }
}

export async function updateApartmentOnAirtable(
  airtableId: string,
  fields: ApartmentFields,
): Promise<boolean> {
  try {
    await updateApartment(airtableId, fields)
    return true
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.warn("[airtable] updateApartment failed:", message)
    return false
  }
}

export async function archiveApartmentOnAirtable(
  airtableId: string,
): Promise<boolean> {
  try {
    await archiveApartment(airtableId)
    return true
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.warn("[airtable] archiveApartment failed:", message)
    return false
  }
}

// === CLEANERS ===

export type CleanerPayload = {
  name: string
  phone?: string | null
  cleanerGroup: CleanerGroup
  /** insieme dei nomi zona selezionati per questo cleaner */
  selectedZoneNames: Set<string>
  /** tutti i nomi zona (le 10 zone fisse) per spegnere i checkbox non selezionati */
  allZoneNames: string[]
}

export type CleanerFields = Partial<FieldSet>

export function buildCleanerAirtableFields(p: CleanerPayload): CleanerFields {
  const fields: CleanerFields = {
    Nome: p.name,
    Gruppo: p.cleanerGroup,
    Cellulare: p.phone ?? "",
  }
  for (const zoneName of p.allZoneNames) {
    fields[zoneName] = p.selectedZoneNames.has(zoneName)
  }
  return fields
}

export async function createCleaner(
  fields: CleanerFields,
): Promise<AirtableRecord<FieldSet>> {
  const { base, env } = getBase()
  return base(env.cleanersTable).create(fields, { typecast: true })
}

export async function updateCleaner(
  airtableId: string,
  fields: CleanerFields,
): Promise<AirtableRecord<FieldSet>> {
  const { base, env } = getBase()
  return base(env.cleanersTable).update(airtableId, fields, { typecast: true })
}

/**
 * "Archivia" un cleaner valorizzando la colonna Airtable "Status" = "Archived".
 * Richiede una colonna single-select "Status" con opzione "Archived" sulla tabella Cleaner.
 */
export async function archiveCleaner(
  airtableId: string,
): Promise<AirtableRecord<FieldSet>> {
  const { base, env } = getBase()
  return base(env.cleanersTable).update(
    airtableId,
    { Status: "Archived" },
    { typecast: true },
  )
}
