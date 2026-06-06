import { config as loadEnv } from "dotenv"
import { mkdir, writeFile } from "node:fs/promises"
import { createInterface } from "node:readline/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { LinenType, PrismaClient } from "@bnb-ops/db"

import {
  AptRow,
  buildIndexes,
  COLUMN_TO_LINEN,
  findApartment,
  MatchMethod,
} from "./linen-match.js"

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(__dirname, "../../.env") })

const {
  AIRTABLE_TOKEN,
  AIRTABLE_BASE_ID,
  AIRTABLE_TABLE_INVENTARIO_BIANCHERIA,
} = process.env
if (!AIRTABLE_TOKEN || !AIRTABLE_BASE_ID || !AIRTABLE_TABLE_INVENTARIO_BIANCHERIA) {
  console.error(
    "Missing env. Servono: AIRTABLE_TOKEN, AIRTABLE_BASE_ID, AIRTABLE_TABLE_INVENTARIO_BIANCHERIA",
  )
  process.exit(1)
}

const prisma = new PrismaClient()
const DATA_DIR = resolve(__dirname, "../../data")
const SKIP_CONFIRM = process.argv.includes("--yes") || process.argv.includes("-y")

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

type AirtableRecord = {
  id: string
  fields: Record<string, unknown>
}

type AirtableListResponse = {
  records: AirtableRecord[]
  offset?: string
}

async function fetchAllRecords(): Promise<AirtableRecord[]> {
  const out: AirtableRecord[] = []
  let offset: string | undefined
  do {
    const url = new URL(
      `https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${AIRTABLE_TABLE_INVENTARIO_BIANCHERIA}`,
    )
    url.searchParams.set("pageSize", "100")
    if (offset) url.searchParams.set("offset", offset)
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${AIRTABLE_TOKEN}` },
    })
    if (!res.ok) {
      const body = await res.text().catch(() => "")
      throw new Error(`Airtable fetch HTTP ${res.status}: ${body.slice(0, 300)}`)
    }
    const data = (await res.json()) as AirtableListResponse
    out.push(...data.records)
    offset = data.offset
  } while (offset)
  return out
}

function toNumber(v: unknown): number {
  if (typeof v === "number") return Math.max(0, Math.floor(v))
  if (typeof v === "string") {
    const n = parseInt(v, 10)
    return Number.isFinite(n) ? Math.max(0, n) : 0
  }
  return 0
}

function toStr(v: unknown): string {
  if (typeof v === "string") return v
  if (v == null) return ""
  return String(v)
}

async function confirm(prompt: string): Promise<boolean> {
  if (SKIP_CONFIRM) return true
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question(prompt)
  rl.close()
  return answer.trim().toLowerCase() === "y"
}

type FuzzyEntry = {
  csvName: string
  dbName: string
  method: Exclude<MatchMethod, "exact">
}

async function main() {
  const log = new Logger()

  log.log("=== IMPORT LINEN STOCK FROM AIRTABLE ===")
  log.log("")
  log.log(`Base: ${AIRTABLE_BASE_ID}`)
  log.log(`Tabella: ${AIRTABLE_TABLE_INVENTARIO_BIANCHERIA}`)
  log.log("")
  log.log("Fetching record da Airtable...")

  const records = await fetchAllRecords()
  log.log(`  recuperati ${records.length} record da Airtable`)
  log.log("")

  const apartments: AptRow[] = await prisma.apartment.findMany({
    where: { active: true },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  })
  log.log(`Apt attivi in DB: ${apartments.length}`)
  log.log("")

  const { byExact, byNormalized } = buildIndexes(apartments)

  // Pre-compute matching + counts senza scrivere
  type PlannedRow = {
    aptId: string
    aptName: string
    sourceName: string
    values: Map<LinenType, number>
  }
  const planned: PlannedRow[] = []
  const matchedAptIds = new Set<string>()
  const exactMatched: string[] = []
  const fuzzyMatched: FuzzyEntry[] = []
  const airtableUnmatched: string[] = []
  const ambiguous: Array<{ csvName: string; candidates: string[] }> = []
  const airtableTotals: Partial<Record<LinenType, number>> = {}

  for (const rec of records) {
    const rawName = toStr(rec.fields["Appartamento"]).trim()
    if (rawName.length === 0) continue

    const result = findApartment(rawName, apartments, byExact, byNormalized)
    if (result.kind === "none") {
      airtableUnmatched.push(rawName)
      continue
    }
    if (result.kind === "ambiguous") {
      ambiguous.push({
        csvName: rawName,
        candidates: result.candidates.map((c) => c.name),
      })
      airtableUnmatched.push(rawName)
      continue
    }

    const { apt, method } = result.hit
    matchedAptIds.add(apt.id)
    if (method === "exact") {
      exactMatched.push(rawName)
    } else {
      fuzzyMatched.push({ csvName: rawName, dbName: apt.name, method })
    }

    const values = new Map<LinenType, number>()
    for (const [col, linenType] of Object.entries(COLUMN_TO_LINEN)) {
      const qty = toNumber(rec.fields[col])
      values.set(linenType, qty)
      airtableTotals[linenType] = (airtableTotals[linenType] ?? 0) + qty
    }
    planned.push({
      aptId: apt.id,
      aptName: apt.name,
      sourceName: rawName,
      values,
    })
  }

  const dbWithoutStock = apartments
    .filter((a) => !matchedAptIds.has(a.id))
    .map((a) => a.name)
    .sort((a, b) => a.localeCompare(b))

  log.log("=== ANTEPRIMA ===")
  log.log("")
  log.log(`✅ EXACT MATCH: ${exactMatched.length} apt`)
  log.log(`🔀 FUZZY MATCH: ${fuzzyMatched.length} apt`)
  for (const m of fuzzyMatched) {
    log.log(`   - Airtable "${m.csvName}" → DB "${m.dbName}" (${m.method})`)
  }
  log.log("")
  log.log(`⚠️  AIRTABLE NON MATCHATI: ${airtableUnmatched.length}`)
  for (const n of airtableUnmatched) log.log(`   - "${n}"`)
  log.log("")
  if (ambiguous.length > 0) {
    log.log(`❗ AMBIGUI (>1 candidato in contains): ${ambiguous.length}`)
    for (const a of ambiguous) {
      log.log(`   - Airtable "${a.csvName}" → candidati: ${a.candidates.join(", ")}`)
    }
    log.log("")
  }
  log.log(`📭 DB APT SENZA STOCK (non in Airtable): ${dbWithoutStock.length}`)
  for (const n of dbWithoutStock) log.log(`   - "${n}"`)
  log.log("")

  log.log("📊 TOTALI PER TIPO (Airtable somma → upsert nel DB):")
  for (const [col, linenType] of Object.entries(COLUMN_TO_LINEN)) {
    const total = airtableTotals[linenType] ?? 0
    log.log(`   ${col.padEnd(18)} → ${linenType.padEnd(28)} ${total}`)
  }
  log.log("")
  log.log(`Verranno fatti ${planned.length * Object.keys(COLUMN_TO_LINEN).length} upsert su LinenStock.`)
  log.log("")

  const ok = await confirm("Procedere con import? (y/N) ")
  if (!ok) {
    log.log("Annullato dall'utente.")
    await writeReport(log)
    process.exit(0)
  }

  // Write phase
  log.log("")
  log.log("Scrivo LinenStock...")
  let upserts = 0
  for (const row of planned) {
    for (const [linenType, qty] of row.values) {
      await prisma.linenStock.upsert({
        where: {
          apartmentId_linenType: {
            apartmentId: row.aptId,
            linenType,
          },
        },
        create: { apartmentId: row.aptId, linenType, quantity: qty },
        update: { quantity: qty },
      })
      upserts++
    }
  }

  // DB totals dopo scrittura
  const dbTotalsRows = await prisma.linenStock.groupBy({
    by: ["linenType"],
    _sum: { quantity: true },
  })
  const dbTotals: Partial<Record<LinenType, number>> = {}
  for (const r of dbTotalsRows) {
    dbTotals[r.linenType] = r._sum.quantity ?? 0
  }

  log.log("")
  log.log("=== FINE IMPORT ===")
  log.log("")
  log.log(`✅ Apt processati: ${planned.length}`)
  log.log(`✅ Upsert eseguiti: ${upserts}`)
  log.log("")
  log.log("📊 Confronto totali (DB ↔ Airtable):")
  for (const [col, linenType] of Object.entries(COLUMN_TO_LINEN)) {
    const dbVal = dbTotals[linenType] ?? 0
    const atVal = airtableTotals[linenType] ?? 0
    const status = dbVal === atVal ? "✅" : "⚠️"
    const note = dbVal === atVal ? "match" : `airtable=${atVal}, db=${dbVal}`
    log.log(`   ${status} ${col.padEnd(18)} db=${dbVal} ${note}`)
  }
  log.log("")

  await writeReport(log)
}

async function writeReport(log: Logger): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  const reportPath = resolve(
    DATA_DIR,
    `import-linen-stock-from-airtable-report-${stamp}.txt`,
  )
  await writeFile(reportPath, log.text(), "utf8")
  console.log("")
  console.log(`📄 Report salvato in: ${reportPath}`)
}

main()
  .catch((err) => {
    console.error("Errore:", err instanceof Error ? err.message : err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
