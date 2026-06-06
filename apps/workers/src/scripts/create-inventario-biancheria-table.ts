import { config as loadEnv } from "dotenv"
import { fileURLToPath } from "node:url"
import { dirname, resolve } from "node:path"

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(__dirname, "../../.env") })

const { AIRTABLE_TOKEN, AIRTABLE_BASE_ID } = process.env
if (!AIRTABLE_TOKEN || !AIRTABLE_BASE_ID) {
  console.error("Missing AIRTABLE_TOKEN or AIRTABLE_BASE_ID")
  process.exit(1)
}

const TABLE_NAME = "Inventario biancheria"

/**
 * Varianti di dateFormat da provare in sequenza per il campo
 * "Data ultimo conteggio" — Airtable Meta API rifiuta valori
 * non whitelisted con HTTP 422 INVALID_FIELD_TYPE_OPTIONS_FOR_CREATE.
 *
 * L'ordine va dal più desiderato (european uppercase) al fallback safe.
 * Se tutte falliscono, la tabella viene creata SENZA il campo data:
 * lo si aggiunge a mano da UI Airtable (1 click).
 */
const DATE_FORMAT_VARIANTS: Array<{ label: string; dateFormat: unknown }> = [
  { label: "european D/M/YYYY", dateFormat: { name: "european", format: "D/M/YYYY" } },
  { label: "european d/M/yyyy", dateFormat: { name: "european", format: "d/M/yyyy" } },
  { label: "local (no format)", dateFormat: { name: "local" } },
  { label: "iso YYYY-MM-DD", dateFormat: { name: "iso", format: "YYYY-MM-DD" } },
  { label: "friendly LL", dateFormat: { name: "friendly", format: "LL" } },
]

const NUMBER_COLUMNS = [
  "Piccolo",
  "Viso",
  "Tappeto",
  "Doccia",
  "Lenz. matrim.",
  "Lenz. francese",
  "Lenz. singole",
  "Federe",
  "Sacco matrim.",
  "Sacco singole",
  "Carta igienica",
] as const

function buildFields(dateField: object | null): object[] {
  const numbers = NUMBER_COLUMNS.map((name) => ({
    name,
    type: "number",
    options: { precision: 0 },
  }))
  return [
    { name: "Appartamento", type: "singleLineText" },
    ...(dateField ? [dateField] : []),
    ...numbers,
    { name: "Note", type: "singleLineText" },
  ]
}

const ALREADY_EXISTS_ERROR_TYPES = new Set([
  "DUPLICATE_TABLE_NAME",
  "TABLE_NAME_ALREADY_EXISTS",
])

const DATE_FORMAT_ERROR_TYPES = new Set([
  "INVALID_FIELD_TYPE_OPTIONS_FOR_CREATE",
  "INVALID_REQUEST_BODY",
])

type AirtableErrorBody = {
  error?: { type?: string; message?: string }
}

type ExistingTable = { id: string; name: string }

async function listTables(): Promise<ExistingTable[]> {
  const url = `https://api.airtable.com/v0/meta/bases/${AIRTABLE_BASE_ID}/tables`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${AIRTABLE_TOKEN}` },
  })
  if (!res.ok) {
    throw new Error(`List tables failed: HTTP ${res.status}`)
  }
  const data = (await res.json()) as { tables: ExistingTable[] }
  return data.tables
}

type AttemptResult =
  | { kind: "ok"; tableId: string }
  | { kind: "already_exists"; errType: string }
  | { kind: "date_format_rejected"; errType: string; body: string }
  | { kind: "auth_error"; status: number; body: string }
  | { kind: "other_error"; status: number; errType: string; body: string }

async function attemptCreate(fields: object[]): Promise<AttemptResult> {
  const url = `https://api.airtable.com/v0/meta/bases/${AIRTABLE_BASE_ID}/tables`
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${AIRTABLE_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: TABLE_NAME,
      description: "Stock biancheria per appartamento (conteggio periodico)",
      fields,
    }),
  })

  if (res.ok) {
    const data = (await res.json()) as { id: string }
    return { kind: "ok", tableId: data.id }
  }

  const text = await res.text().catch(() => "")
  let parsed: AirtableErrorBody | null = null
  try {
    parsed = text ? (JSON.parse(text) as AirtableErrorBody) : null
  } catch {
    parsed = null
  }
  const errType = parsed?.error?.type ?? ""

  if (res.status === 422 && ALREADY_EXISTS_ERROR_TYPES.has(errType)) {
    return { kind: "already_exists", errType }
  }
  if (res.status === 422 && DATE_FORMAT_ERROR_TYPES.has(errType)) {
    return { kind: "date_format_rejected", errType, body: text }
  }
  if (res.status === 401 || res.status === 403) {
    return { kind: "auth_error", status: res.status, body: text }
  }
  return {
    kind: "other_error",
    status: res.status,
    errType,
    body: text,
  }
}

function logAuthError(): void {
  console.error("\n❌ Permessi insufficienti sul token Airtable.")
  console.error("   Il PAT deve avere gli scope: schema.bases:read + schema.bases:write")
  console.error("   Crea un nuovo PAT qui: https://airtable.com/create/tokens\n")
}

async function createTable(): Promise<{
  tableId: string | null
  dateFieldIncluded: boolean
  alreadyExisted: boolean
}> {
  // Step 1: prova ogni variante di dateFormat
  for (const variant of DATE_FORMAT_VARIANTS) {
    console.log(`  Tentativo: campo data con "${variant.label}"...`)
    const dateField = {
      name: "Data ultimo conteggio",
      type: "date",
      options: { dateFormat: variant.dateFormat },
    }
    const result = await attemptCreate(buildFields(dateField))

    if (result.kind === "ok") {
      console.log(`  ✅ Accettato: ${variant.label}`)
      return { tableId: result.tableId, dateFieldIncluded: true, alreadyExisted: false }
    }
    if (result.kind === "already_exists") {
      console.log(`  ⚠️  Tabella già esistente (${result.errType}).`)
      return { tableId: null, dateFieldIncluded: true, alreadyExisted: true }
    }
    if (result.kind === "date_format_rejected") {
      console.log(`  ✗ Rifiutato (${result.errType}).`)
      console.log(`    Body: ${result.body.slice(0, 500)}`)
      // continua con la prossima variante
      continue
    }
    if (result.kind === "auth_error") {
      logAuthError()
      throw new Error(`Create table HTTP ${result.status}: ${result.body}`)
    }
    // other_error: errore non sui dateFormat, propaga
    throw new Error(
      `Create table HTTP ${result.status}${result.errType ? ` (${result.errType})` : ""}: ${result.body}`,
    )
  }

  // Step 2: fallback senza campo data
  console.log("")
  console.log("⚠️  Tutte le varianti di dateFormat rifiutate da Airtable.")
  console.log("    Creo la tabella SENZA campo 'Data ultimo conteggio' — aggiungilo a mano da UI.")
  console.log("")

  const result = await attemptCreate(buildFields(null))
  if (result.kind === "ok") {
    return { tableId: result.tableId, dateFieldIncluded: false, alreadyExisted: false }
  }
  if (result.kind === "already_exists") {
    console.log(`⚠️  Tabella già esistente (${result.errType}).`)
    return { tableId: null, dateFieldIncluded: false, alreadyExisted: true }
  }
  if (result.kind === "auth_error") {
    logAuthError()
    throw new Error(`Create table HTTP ${result.status}: ${result.body}`)
  }
  if (result.kind === "other_error") {
    throw new Error(
      `Create table (senza data) HTTP ${result.status}${result.errType ? ` (${result.errType})` : ""}: ${result.body}`,
    )
  }
  throw new Error(
    `Create table (senza data) rifiutato (${result.errType}): ${result.body}`,
  )
}

async function main() {
  console.log(`Creazione tabella "${TABLE_NAME}" su Airtable...`)
  console.log("")
  const { tableId, dateFieldIncluded, alreadyExisted } = await createTable()

  let finalId = tableId
  if (!finalId) {
    const tables = await listTables()
    const existing = tables.find((t) => t.name === TABLE_NAME)
    if (!existing) {
      console.error(`❌ Tabella "${TABLE_NAME}" non trovata né creata. Verifica manualmente su Airtable.`)
      process.exit(1)
    }
    finalId = existing.id
    console.log(`✅ Tabella esistente recuperata: id=${finalId}`)
  } else if (alreadyExisted) {
    // not reachable but for completeness
  } else {
    console.log(`✅ Tabella creata: id=${finalId}`)
  }

  if (!dateFieldIncluded && !alreadyExisted) {
    console.log("")
    console.log("⚠️  Il campo 'Data ultimo conteggio' (tipo Date, formato europeo) NON è stato creato.")
    console.log("    Aggiungilo manualmente dall'UI Airtable.")
  }

  console.log("")
  console.log("Aggiungi a apps/workers/.env:")
  console.log(`AIRTABLE_TABLE_INVENTARIO_BIANCHERIA=${finalId}`)
  console.log("")
}

main().catch((err) => {
  console.error("Errore:", err instanceof Error ? err.message : err)
  process.exit(1)
})
