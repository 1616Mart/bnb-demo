import { config as loadEnv } from "dotenv"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { GeocodeStatus, PrismaClient } from "@bnb-ops/db"

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(__dirname, "../../.env") })

const prisma = new PrismaClient()

const CACHE_PATH = resolve(__dirname, "../../data/geocode/cache.json")
const APPLY = process.argv.includes("--apply")

type CacheValue = {
  lat: number
  lon: number
  display_name: string
  type: string
}

type Cache = Record<string, CacheValue | null>

type MatchLevel =
  | "EXACT"
  | "PREFIX"
  | "SUFFIX_MATCH"
  | "WORD_OVERLAP"
  | "FUZZY"

type Match = {
  cacheKey: string
  level: MatchLevel
  entry: CacheValue
}

type AptReport = {
  aptId: string
  aptName: string
  aptAddress: string
  matches: Match[]
}

type Bucket = {
  apt: AptReport
  best: Match
}

const STOPWORDS = new Set([
  "via",
  "viale",
  "corso",
  "piazza",
  "di",
  "del",
  "della",
  "appartamento",
  "camera",
  "scala",
])

const LEVEL_ORDER: readonly MatchLevel[] = [
  "EXACT",
  "PREFIX",
  "SUFFIX_MATCH",
  "WORD_OVERLAP",
  "FUZZY",
]

const ADDRESS_PREFIXES = new Set([
  "via",
  "viale",
  "corso",
  "piazza",
  "piazzale",
  "largo",
  "galleria",
  "foro",
  "vicolo",
  "strada",
  "ripa",
  "alzaia",
])

type AddressParts = {
  prefix: string | null
  civic: string | null
  core: string[]
}

function extractParts(s: string): AddressParts {
  const norm = normalize(s)
  if (!norm) return { prefix: null, civic: null, core: [] }
  const tokens = norm.split(" ")
  let startIdx = 0
  let prefix: string | null = null
  if (tokens.length > 0 && ADDRESS_PREFIXES.has(tokens[0]!)) {
    prefix = tokens[0]!
    startIdx = 1
  }
  let civicIdx = -1
  for (let i = startIdx; i < tokens.length; i++) {
    if (/^\d+$/.test(tokens[i]!)) {
      civicIdx = i
      break
    }
  }
  if (civicIdx < 0) {
    return { prefix, civic: null, core: tokens.slice(startIdx) }
  }
  return {
    prefix,
    civic: tokens[civicIdx]!,
    core: tokens.slice(startIdx, civicIdx),
  }
}

function isSuffixMatch(coreA: string[], coreB: string[]): boolean {
  if (coreA.length === 0 || coreB.length === 0) return false
  const [short, long] =
    coreA.length <= coreB.length ? [coreA, coreB] : [coreB, coreA]
  const tail = long.slice(long.length - short.length)
  for (let i = 0; i < short.length - 1; i++) {
    if (short[i] !== tail[i]) return false
  }
  const lastShort = short[short.length - 1]!
  const lastTail = tail[tail.length - 1]!
  if (lastShort === lastTail) return true
  // Tolleranza 1 refuso solo se i due core hanno la stessa lunghezza:
  // se manca anche un prenome (short < long) + typo, scartiamo.
  if (short.length === long.length) {
    return levenshtein(lastShort, lastTail) <= 1
  }
  return false
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function extractVia(cacheKey: string): string {
  const idx = cacheKey.indexOf("|")
  return idx < 0 ? cacheKey : cacheKey.slice(0, idx)
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  )
  for (let i = 0; i <= a.length; i++) dp[i][0] = i
  for (let j = 0; j <= b.length; j++) dp[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      )
    }
  }
  return dp[a.length][b.length]
}

function classifyMatch(
  aptNorm: string,
  viaNorm: string,
  aptParts: AddressParts,
  viaParts: AddressParts,
): MatchLevel | null {
  if (!aptNorm || !viaNorm) return null
  if (aptNorm === viaNorm) return "EXACT"
  if (
    aptNorm.length >= 3 &&
    viaNorm.length >= 3 &&
    (aptNorm.startsWith(viaNorm) || viaNorm.startsWith(aptNorm))
  ) {
    return "PREFIX"
  }
  if (
    aptParts.prefix &&
    viaParts.prefix &&
    aptParts.prefix === viaParts.prefix &&
    aptParts.civic &&
    viaParts.civic &&
    aptParts.civic === viaParts.civic &&
    isSuffixMatch(aptParts.core, viaParts.core)
  ) {
    return "SUFFIX_MATCH"
  }
  const wordsA = aptNorm.split(" ").filter((w) => !STOPWORDS.has(w))
  const wordsB = viaNorm.split(" ").filter((w) => !STOPWORDS.has(w))
  if (wordsA.length > 0 && wordsB.length > 0) {
    const setB = new Set(wordsB)
    const common = wordsA.filter((w) => setB.has(w))
    const overlapA = common.length / wordsA.length
    const overlapB = common.length / wordsB.length
    if (overlapA >= 0.8 && overlapB >= 0.8) return "WORD_OVERLAP"
  }
  const longest = Math.max(aptNorm.length, viaNorm.length)
  const threshold = longest < 30 ? 3 : 5
  if (levenshtein(aptNorm, viaNorm) <= threshold) return "FUZZY"
  return null
}

function printBucket(label: string, items: Bucket[]): void {
  console.log(`\n=== ${label} (n=${items.length}) ===`)
  for (const { apt, best } of items) {
    console.log(
      `  ${apt.aptName} | "${apt.aptAddress}" → "${best.cacheKey}" (${best.entry.lat}, ${best.entry.lon})`,
    )
  }
}

async function main(): Promise<void> {
  const cacheRaw = readFileSync(CACHE_PATH, "utf-8")
  const cache = JSON.parse(cacheRaw) as Cache
  const cachePrep = Object.entries(cache)
    .filter((kv): kv is [string, CacheValue] => kv[1] != null)
    .map(([key, entry]) => {
      const via = extractVia(key)
      return {
        key,
        via,
        viaNorm: normalize(via),
        viaParts: extractParts(via),
        entry,
      }
    })

  console.log(`Cache: ${cachePrep.length} entries valide`)

  const apartments = await prisma.apartment.findMany({
    select: { id: true, name: true, address: true },
    orderBy: { name: "asc" },
  })

  console.log(`Apartment: ${apartments.length} record in DB`)

  const reports: AptReport[] = []
  for (const apt of apartments) {
    const aptNorm = normalize(apt.address)
    const aptParts = extractParts(apt.address)
    const matches: Match[] = []
    for (const c of cachePrep) {
      const level = classifyMatch(aptNorm, c.viaNorm, aptParts, c.viaParts)
      if (level) {
        matches.push({ cacheKey: c.key, level, entry: c.entry })
      }
    }
    reports.push({
      aptId: apt.id,
      aptName: apt.name,
      aptAddress: apt.address,
      matches,
    })
  }

  const exact: Bucket[] = []
  const prefix: Bucket[] = []
  const suffix: Bucket[] = []
  const wordOverlap: Bucket[] = []
  const fuzzy: Bucket[] = []
  const ambiguous: AptReport[] = []
  const unmatched: AptReport[] = []

  for (const r of reports) {
    if (r.matches.length === 0) {
      unmatched.push(r)
      continue
    }
    let placed = false
    for (const level of LEVEL_ORDER) {
      const atLevel = r.matches.filter((m) => m.level === level)
      if (atLevel.length === 0) continue
      if (atLevel.length === 1) {
        const bucket: Bucket = { apt: r, best: atLevel[0]! }
        if (level === "EXACT") exact.push(bucket)
        else if (level === "PREFIX") prefix.push(bucket)
        else if (level === "SUFFIX_MATCH") suffix.push(bucket)
        else if (level === "WORD_OVERLAP") wordOverlap.push(bucket)
        else fuzzy.push(bucket)
        placed = true
        break
      }
      ambiguous.push(r)
      placed = true
      break
    }
    if (!placed) unmatched.push(r)
  }

  printBucket("EXACT MATCH", exact)
  printBucket("PREFIX MATCH", prefix)
  printBucket("SUFFIX_MATCH", suffix)
  printBucket("WORD_OVERLAP", wordOverlap)
  printBucket("FUZZY", fuzzy)

  console.log(`\n=== AMBIGUOUS (n=${ambiguous.length}) ===`)
  for (const apt of ambiguous) {
    console.log(`  ${apt.aptName} | "${apt.aptAddress}"`)
    for (const m of apt.matches) {
      console.log(
        `    [${m.level}] "${m.cacheKey}" (${m.entry.lat}, ${m.entry.lon})`,
      )
    }
  }

  console.log(`\n=== UNMATCHED (n=${unmatched.length}) ===`)
  for (const apt of unmatched) {
    console.log(`  ${apt.aptName} | "${apt.aptAddress}"`)
  }

  console.log(`\nTotale apt: ${apartments.length}`)
  console.log(`  EXACT:        ${exact.length}`)
  console.log(`  PREFIX:       ${prefix.length}`)
  console.log(`  SUFFIX_MATCH: ${suffix.length}`)
  console.log(`  WORD_OVERLAP: ${wordOverlap.length}`)
  console.log(`  FUZZY:        ${fuzzy.length}`)
  console.log(`  AMBIGUOUS:    ${ambiguous.length}`)
  console.log(`  UNMATCHED:    ${unmatched.length}`)

  if (!APPLY) {
    console.log("\nDry-run. Per applicare: --apply")
    return
  }

  type ApplyItem = { apt: AptReport; best: Match; status: GeocodeStatus }
  const toApply: ApplyItem[] = [
    ...exact.map<ApplyItem>((b) => ({
      apt: b.apt,
      best: b.best,
      status: GeocodeStatus.OK,
    })),
    ...prefix.map<ApplyItem>((b) => ({
      apt: b.apt,
      best: b.best,
      status: GeocodeStatus.OK,
    })),
    ...suffix.map<ApplyItem>((b) => ({
      apt: b.apt,
      best: b.best,
      status: GeocodeStatus.OK,
    })),
    ...wordOverlap.map<ApplyItem>((b) => ({
      apt: b.apt,
      best: b.best,
      status: GeocodeStatus.OK,
    })),
    ...fuzzy.map<ApplyItem>((b) => ({
      apt: b.apt,
      best: b.best,
      status: GeocodeStatus.NEEDS_REVIEW,
    })),
  ]

  let updated = 0
  let needsReview = 0
  for (const { apt, best, status } of toApply) {
    await prisma.apartment.update({
      where: { id: apt.aptId },
      data: {
        latitude: best.entry.lat,
        longitude: best.entry.lon,
        geocodeStatus: status,
      },
    })
    updated++
    if (status === GeocodeStatus.NEEDS_REVIEW) needsReview++
  }

  console.log(`\nAggiornati ${updated} apt, di cui ${needsReview} needs_review`)
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
