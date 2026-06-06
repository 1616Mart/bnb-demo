import { config as loadEnv } from "dotenv"
import { readFile, mkdir, writeFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { LinenType, PrismaClient } from "@bnb-ops/db"

import {
  AptRow,
  buildIndexes,
  COLUMN_TO_LINEN,
  findApartment,
} from "./linen-match.js"

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(__dirname, "../../.env") })

const prisma = new PrismaClient()

const DATA_DIR = resolve(__dirname, "../../data")
const CSV_PATH = resolve(DATA_DIR, "linen-stock-initial.csv")

/** Logger che scrive su console e accumula testo per il file di report. */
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

/** Parser CSV minimale che supporta campi quotati con virgole interne. */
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

type FuzzyEntry = {
  csvName: string
  dbName: string
  method: "normalized" | "contains"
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
        "   Posiziona il file in apps/workers/data/linen-stock-initial.csv e rilancia.\n",
      )
      process.exit(1)
    }
    throw err
  }

  const rows = parseCsv(csvText).filter((r) =>
    r.some((c) => c.trim().length > 0),
  )
  if (rows.length < 2) {
    console.error("CSV vuoto o senza dati.")
    process.exit(1)
  }

  const header = rows[0].map((c) => c.trim())
  const aptColIdx = 0
  const linenColumns: { idx: number; linenType: LinenType; name: string }[] = []
  const unknownColumns: string[] = []
  for (let i = 1; i < header.length; i++) {
    const colName = header[i]
    if (colName.length === 0) continue
    const linen = COLUMN_TO_LINEN[colName]
    if (!linen) {
      unknownColumns.push(colName)
      continue
    }
    linenColumns.push({ idx: i, linenType: linen, name: colName })
  }

  const apartments: AptRow[] = await prisma.apartment.findMany({
    where: { active: true },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  })
  const { byExact, byNormalized } = buildIndexes(apartments)

  const csvTotals: Record<string, number> = {}
  const matchedAptIds = new Set<string>()
  const exactMatched: string[] = []
  const fuzzyMatched: FuzzyEntry[] = []
  const csvUnmatched: string[] = []
  const ambiguous: Array<{ csvName: string; candidates: string[] }> = []

  let importedRows = 0
  let upserts = 0

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]
    const rawName = (row[aptColIdx] ?? "").trim()
    if (rawName.length === 0) continue
    if (rawName.toUpperCase() === "TOTALE") {
      for (const col of linenColumns) {
        csvTotals[col.name] = parseInteger(row[col.idx])
      }
      continue
    }

    const result = findApartment(rawName, apartments, byExact, byNormalized)
    if (result.kind === "none") {
      csvUnmatched.push(rawName)
      continue
    }
    if (result.kind === "ambiguous") {
      ambiguous.push({
        csvName: rawName,
        candidates: result.candidates.map((c) => c.name),
      })
      csvUnmatched.push(rawName)
      continue
    }

    const { apt, method } = result.hit
    matchedAptIds.add(apt.id)
    if (method === "exact") {
      exactMatched.push(rawName)
    } else {
      fuzzyMatched.push({
        csvName: rawName,
        dbName: apt.name,
        method,
      })
    }

    importedRows++
    for (const col of linenColumns) {
      const qty = parseInteger(row[col.idx])
      await prisma.linenStock.upsert({
        where: {
          apartmentId_linenType: {
            apartmentId: apt.id,
            linenType: col.linenType,
          },
        },
        create: {
          apartmentId: apt.id,
          linenType: col.linenType,
          quantity: qty,
        },
        update: { quantity: qty },
      })
      upserts++
    }
  }

  // DB apt non matchati = active apartments NOT in matchedAptIds
  const dbWithoutStock = apartments
    .filter((a) => !matchedAptIds.has(a.id))
    .map((a) => a.name)
    .sort((a, b) => a.localeCompare(b))

  // Totali per tipo dal DB
  const dbTotalsRows = await prisma.linenStock.groupBy({
    by: ["linenType"],
    _sum: { quantity: true },
  })
  const dbTotals: Partial<Record<LinenType, number>> = {}
  for (const r of dbTotalsRows) {
    dbTotals[r.linenType] = r._sum.quantity ?? 0
  }

  // === REPORT ===
  log.log("")
  log.log("=== REPORT IMPORT ===")
  log.log("")
  log.log(`CSV: ${CSV_PATH}`)
  log.log(`Apt active in DB: ${apartments.length}`)
  log.log(`Righe upsert LinenStock: ${upserts}`)
  log.log("")

  if (unknownColumns.length > 0) {
    log.log(`⚠️  Colonne CSV ignorate (no mapping): ${unknownColumns.join(", ")}`)
    log.log("")
  }

  log.log(`✅ IMPORTATI ESATTAMENTE: ${exactMatched.length} apt`)
  log.log("")

  log.log(`🔀 IMPORTATI VIA FUZZY MATCH: ${fuzzyMatched.length} apt`)
  for (const m of fuzzyMatched) {
    log.log(`   - CSV "${m.csvName}" → DB "${m.dbName}" (${m.method})`)
  }
  log.log("")

  log.log(
    `⚠️  CSV ROW NON MATCHATE (apt presenti nel CSV ma non nel DB): ${csvUnmatched.length}`,
  )
  for (const name of csvUnmatched) {
    log.log(`   - "${name}"`)
  }
  log.log("")

  if (ambiguous.length > 0) {
    log.log(`❗ AMBIGUI (contains ha matchato più di 1 apt): ${ambiguous.length}`)
    for (const a of ambiguous) {
      log.log(`   - CSV "${a.csvName}" → candidati: ${a.candidates.join(", ")}`)
    }
    log.log("")
  }

  log.log(
    `📭 DB APT SENZA STOCK (apt nel DB ma non presenti nel CSV): ${dbWithoutStock.length}`,
  )
  for (const name of dbWithoutStock) {
    log.log(`   - "${name}"`)
  }
  log.log("")

  log.log("📊 TOTALI PER TIPO (DB ↔ CSV):")
  for (const col of linenColumns) {
    const dbValue = dbTotals[col.linenType] ?? 0
    const csvValue = csvTotals[col.name]
    const ok = csvValue === undefined || dbValue === csvValue ? "✅" : "⚠️"
    const cmp =
      csvValue === undefined
        ? "(no TOTALE nel CSV)"
        : dbValue === csvValue
          ? "match"
          : `csv=${csvValue}`
    log.log(`   ${ok} ${col.name.padEnd(18)} db=${dbValue} ${cmp}`)
  }
  log.log("")
  log.log("=== FINE REPORT ===")

  // Save report file
  await mkdir(DATA_DIR, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  const reportPath = resolve(DATA_DIR, `import-linen-stock-report-${stamp}.txt`)
  await writeFile(reportPath, log.text(), "utf8")
  console.log("")
  console.log(`📄 Report salvato in: ${reportPath}`)
}

main()
  .catch((err) => {
    console.error("Errore:", err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
