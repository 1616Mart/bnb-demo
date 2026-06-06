import { config as loadEnv } from "dotenv"
import { readFile, mkdir, writeFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(__dirname, "../../.env") })

const {
  AIRTABLE_TOKEN,
  AIRTABLE_BASE_ID,
  AIRTABLE_TABLE_INVENTARIO_BIANCHERIA,
} = process.env

if (!AIRTABLE_TOKEN || !AIRTABLE_BASE_ID || !AIRTABLE_TABLE_INVENTARIO_BIANCHERIA) {
  console.error(
    "Missing env vars. Servono: AIRTABLE_TOKEN, AIRTABLE_BASE_ID, AIRTABLE_TABLE_INVENTARIO_BIANCHERIA",
  )
  process.exit(1)
}

const DATA_DIR = resolve(__dirname, "../../data")
const CSV_PATH = resolve(DATA_DIR, "inventario-biancheria.csv")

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

const BATCH_SIZE = 10
const BATCH_DELAY_MS = 250

class Logger {
  lines: string[] = []
  log(line: string): void {
    console.log(line)
    this.lines.push(line)
  }
  text(): string {
    return this.lines.join("\n") + "\n"
  }
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let cur: string[] = []
  let buf = ""
  let inQuotes = false
  let i = 0
  while (i < text.length) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          buf += '"'
          i += 2
          continue
        }
        inQuotes = false
        i++
        continue
      }
      buf += ch
      i++
      continue
    }
    if (ch === '"') {
      inQuotes = true
      i++
      continue
    }
    if (ch === ",") {
      cur.push(buf)
      buf = ""
      i++
      continue
    }
    if (ch === "\r") {
      i++
      continue
    }
    if (ch === "\n") {
      cur.push(buf)
      rows.push(cur)
      cur = []
      buf = ""
      i++
      continue
    }
    buf += ch
    i++
  }
  if (buf.length > 0 || cur.length > 0) {
    cur.push(buf)
    rows.push(cur)
  }
  return rows
}

function parseInteger(value: string | undefined): number {
  if (!value) return 0
  const trimmed = value.trim()
  if (trimmed.length === 0) return 0
  const n = parseInt(trimmed, 10)
  if (Number.isNaN(n)) return 0
  return n
}

/** "30/05/26" → "2026-05-30". Anni 00-99 mappati a 2000-2099. */
function parseItalianDate(value: string | undefined): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (trimmed.length === 0) return null
  const parts = trimmed.split("/")
  if (parts.length !== 3) return null
  const [d, m, y] = parts.map((p) => parseInt(p, 10))
  if ([d, m, y].some((n) => Number.isNaN(n))) return null
  const fullYear = y < 100 ? 2000 + y : y
  const dd = String(d).padStart(2, "0")
  const mm = String(m).padStart(2, "0")
  return `${fullYear}-${mm}-${dd}`
}

type CsvRow = {
  Appartamento: string
  "Data ultimo conteggio"?: string
  Piccolo: number
  Viso: number
  Tappeto: number
  Doccia: number
  "Lenz. matrim.": number
  "Lenz. francese": number
  "Lenz. singole": number
  Federe: number
  "Sacco matrim.": number
  "Sacco singole": number
  "Carta igienica": number
}

type AirtableFields = Record<string, string | number | undefined>

type UpsertResponse = {
  records: Array<{ id: string; fields: AirtableFields }>
  createdRecords?: string[]
  updatedRecords?: string[]
}

async function batchUpsert(
  records: { fields: AirtableFields }[],
): Promise<{ created: number; updated: number; error?: string }> {
  const url = `https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${AIRTABLE_TABLE_INVENTARIO_BIANCHERIA}`
  const body = {
    performUpsert: { fieldsToMergeOn: ["Appartamento"] },
    records,
    typecast: true,
  }
  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${AIRTABLE_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    return {
      created: 0,
      updated: 0,
      error: `HTTP ${res.status}: ${text.slice(0, 300)}`,
    }
  }
  const data = (await res.json()) as UpsertResponse
  return {
    created: (data.createdRecords ?? []).length,
    updated: (data.updatedRecords ?? []).length,
  }
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

async function main() {
  const log = new Logger()

  let csvText: string
  try {
    csvText = await readFile(CSV_PATH, "utf8")
  } catch (err) {
    if (
      err instanceof Error &&
      "code" in err &&
      (err as NodeJS.ErrnoException).code === "ENOENT"
    ) {
      console.error(`\n❌ File CSV non trovato: ${CSV_PATH}`)
      console.error(
        "   Posiziona il file in apps/workers/data/inventario-biancheria.csv e rilancia.\n",
      )
      process.exit(1)
    }
    throw err
  }

  const allRows = parseCsv(csvText).filter((r) =>
    r.some((c) => c.trim().length > 0),
  )
  if (allRows.length < 2) {
    console.error("CSV vuoto o senza dati.")
    process.exit(1)
  }

  const header = allRows[0].map((c) => c.trim())
  const colIdx: Record<string, number> = {}
  for (let i = 0; i < header.length; i++) {
    colIdx[header[i]] = i
  }

  const aptIdx = colIdx["Appartamento"]
  const dateIdx = colIdx["Data ultimo conteggio"]
  if (aptIdx == null) {
    console.error('Colonna "Appartamento" non trovata nel CSV.')
    process.exit(1)
  }

  const parsedRows: CsvRow[] = []
  let skippedTotale = 0
  for (let r = 1; r < allRows.length; r++) {
    const row = allRows[r]
    const apt = (row[aptIdx] ?? "").trim()
    if (apt.length === 0) continue
    if (apt.toUpperCase() === "TOTALE") {
      skippedTotale++
      continue
    }
    const parsed: CsvRow = {
      Appartamento: apt,
      "Data ultimo conteggio":
        dateIdx != null ? parseItalianDate(row[dateIdx]) ?? undefined : undefined,
      Piccolo: 0,
      Viso: 0,
      Tappeto: 0,
      Doccia: 0,
      "Lenz. matrim.": 0,
      "Lenz. francese": 0,
      "Lenz. singole": 0,
      Federe: 0,
      "Sacco matrim.": 0,
      "Sacco singole": 0,
      "Carta igienica": 0,
    }
    for (const col of NUMBER_COLUMNS) {
      const idx = colIdx[col]
      if (idx != null) {
        parsed[col] = parseInteger(row[idx])
      }
    }
    parsedRows.push(parsed)
  }

  log.log("")
  log.log("=== IMPORT INVENTARIO BIANCHERIA ===")
  log.log("")
  log.log(`CSV: ${CSV_PATH}`)
  log.log(`Righe CSV utili: ${parsedRows.length} (riga TOTALE scartata: ${skippedTotale})`)
  log.log("")

  // Batch in upsert groups of BATCH_SIZE
  let totalCreated = 0
  let totalUpdated = 0
  const errors: Array<{ batchIndex: number; aptNames: string[]; error: string }> = []

  for (let i = 0; i < parsedRows.length; i += BATCH_SIZE) {
    const batchIndex = Math.floor(i / BATCH_SIZE) + 1
    const slice = parsedRows.slice(i, i + BATCH_SIZE)
    const records = slice.map((row) => {
      const fields: AirtableFields = {
        Appartamento: row.Appartamento,
      }
      if (row["Data ultimo conteggio"]) {
        fields["Data ultimo conteggio"] = row["Data ultimo conteggio"]
      }
      for (const col of NUMBER_COLUMNS) {
        fields[col] = row[col]
      }
      return { fields }
    })

    const result = await batchUpsert(records)
    if (result.error) {
      errors.push({
        batchIndex,
        aptNames: slice.map((s) => s.Appartamento),
        error: result.error,
      })
      log.log(`   batch ${batchIndex}: ERRORE — ${result.error}`)
    } else {
      totalCreated += result.created
      totalUpdated += result.updated
      log.log(
        `   batch ${batchIndex}: +${result.created} creati, ~${result.updated} aggiornati`,
      )
    }
    if (i + BATCH_SIZE < parsedRows.length) {
      await sleep(BATCH_DELAY_MS)
    }
  }

  log.log("")
  log.log("=== REPORT ===")
  log.log("")
  log.log(`✅ Creati:      ${totalCreated}`)
  log.log(`🔄 Aggiornati:  ${totalUpdated}`)
  log.log(`⚠️  Errori:      ${errors.length}`)
  log.log(`📊 Totale processati: ${totalCreated + totalUpdated}/${parsedRows.length}`)
  log.log("")
  if (errors.length > 0) {
    log.log("Dettaglio errori:")
    for (const e of errors) {
      log.log(`   - batch ${e.batchIndex} (${e.aptNames.length} apt): ${e.error}`)
      log.log(`     apts: ${e.aptNames.join(", ")}`)
    }
    log.log("")
  }
  log.log("=== FINE REPORT ===")

  await mkdir(DATA_DIR, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  const reportPath = resolve(
    DATA_DIR,
    `import-inventario-biancheria-report-${stamp}.txt`,
  )
  await writeFile(reportPath, log.text(), "utf8")
  console.log("")
  console.log(`📄 Report salvato in: ${reportPath}`)

  if (errors.length > 0) process.exit(1)
}

main().catch((err) => {
  console.error("Errore:", err instanceof Error ? err.message : err)
  process.exit(1)
})
