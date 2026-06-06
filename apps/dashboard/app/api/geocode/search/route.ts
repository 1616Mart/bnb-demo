import { NextResponse } from "next/server"

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
const USER_AGENT = "bnb-ops-dashboard/1.0"
const CACHE_TTL_MS = 60 * 1000
const REQUEST_INTERVAL_MS = 1100

type GeocodeHit = {
  displayName: string
  latitude: number
  longitude: number
  type?: string
}

type NominatimResult = {
  lat: string
  lon: string
  display_name: string
  type?: string
}

const ITALIAN_FIRST_NAMES = new Set([
  "giovanni",
  "carlo",
  "francesco",
  "pietro",
  "giuseppe",
  "mario",
  "andrea",
  "luigi",
  "antonio",
  "domenico",
  "bernardo",
  "federico",
  "ludovico",
  "lodovico",
  "felice",
  "lucio",
  "filippo",
  "alessandro",
  "cesare",
  "edoardo",
  "gino",
  "ugo",
  "vittorio",
  "ruggero",
  "ruggiero",
  "tommaso",
  "roberto",
  "alberto",
  "donato",
  "emilio",
  "ernesto",
  "enrico",
  "eugenio",
  "giulio",
  "gaetano",
  "salvatore",
  "ada",
  "lazzaro",
  "scipione",
  "battista",
  "panfilo",
  "ascanio",
  "galileo",
  "luca",
  "matteo",
  "marco",
  "paolo",
  "simone",
  "davide",
  "tiziano",
  "leonardo",
  "gabriele",
  "angelo",
  "gaspare",
  "silvio",
  "massimo",
  "pio",
  "celso",
])

const STREET_PREFIXES = new Set([
  "via",
  "viale",
  "corso",
  "piazza",
  "piazzale",
  "largo",
  "foro",
  "galleria",
  "vicolo",
  "strada",
  "ripa",
  "alzaia",
])

function tokenize(s: string): string[] {
  return s.split(/\s+/).filter((t) => t.length > 0)
}

function findPrefixIdx(tokens: string[]): number {
  if (tokens.length === 0) return -1
  return STREET_PREFIXES.has(tokens[0]!.toLowerCase()) ? 0 : -1
}

function findCivicIdx(tokens: string[], startAt: number): number {
  for (let i = startAt; i < tokens.length; i++) {
    if (/^\d+$/.test(tokens[i]!)) return i
  }
  return -1
}

function stripPrenomi(s: string): string {
  const tokens = tokenize(s)
  if (tokens.length === 0) return s
  const prefixIdx = findPrefixIdx(tokens)
  const out: string[] = []
  let i = 0
  if (prefixIdx === 0) {
    out.push(tokens[0]!)
    i = 1
  }
  // Skip prenomi until first non-prenomo / numeric token.
  while (i < tokens.length) {
    const lower = tokens[i]!.toLowerCase()
    if (!ITALIAN_FIRST_NAMES.has(lower)) break
    i++
  }
  for (; i < tokens.length; i++) out.push(tokens[i]!)
  return out.join(" ")
}

function stripAfterCivic(s: string): string {
  const tokens = tokenize(s)
  if (tokens.length === 0) return s
  const prefixIdx = findPrefixIdx(tokens)
  const civicIdx = findCivicIdx(tokens, prefixIdx + 1)
  if (civicIdx === -1) return s
  return tokens.slice(0, civicIdx + 1).join(" ")
}

function stripCivic(s: string): string {
  const tokens = tokenize(s)
  if (tokens.length === 0) return s
  const prefixIdx = findPrefixIdx(tokens)
  const civicIdx = findCivicIdx(tokens, prefixIdx + 1)
  if (civicIdx === -1) return s
  return [
    ...tokens.slice(0, civicIdx),
    ...tokens.slice(civicIdx + 1),
  ].join(" ")
}

function extractLastSignificantWord(s: string): string {
  const tokens = tokenize(s)
  if (tokens.length === 0) return s
  const prefixIdx = findPrefixIdx(tokens)
  const startMid = prefixIdx + 1
  const civicIdx = findCivicIdx(tokens, startMid)
  const endMid = civicIdx === -1 ? tokens.length : civicIdx
  const mid = tokens.slice(startMid, endMid)
  let lastSig: string | null = null
  for (let i = mid.length - 1; i >= 0; i--) {
    const lower = mid[i]!.toLowerCase()
    if (!ITALIAN_FIRST_NAMES.has(lower)) {
      lastSig = mid[i]!
      break
    }
  }
  if (!lastSig) return s
  const prefix = prefixIdx === 0 ? tokens[0]! : null
  const rest = tokens.slice(endMid)
  return [prefix, lastSig, ...rest].filter((t): t is string => !!t).join(" ")
}

function withItalia(s: string): string {
  const t = s.trim()
  if (!t) return ""
  if (t.toLowerCase().includes("italia")) return t
  return `${t}, Italia`
}

function generateVariants(originalQuery: string): string[] {
  const trimmed = originalQuery.trim()
  const variants: string[] = [
    withItalia(trimmed),
    withItalia(stripPrenomi(trimmed)),
    stripAfterCivic(trimmed),
    stripCivic(trimmed),
    withItalia(extractLastSignificantWord(trimmed)),
  ]
  return Array.from(new Set(variants)).filter((v) => v.length >= 3)
}

let lastRequestAt = 0
let chain: Promise<void> = Promise.resolve()

async function rateLimitedFetch(url: URL): Promise<Response> {
  const myTurn = chain.then(async () => {
    const elapsed = Date.now() - lastRequestAt
    if (lastRequestAt > 0 && elapsed < REQUEST_INTERVAL_MS) {
      await new Promise((r) =>
        setTimeout(r, REQUEST_INTERVAL_MS - elapsed),
      )
    }
    lastRequestAt = Date.now()
    return fetch(url, { headers: { "User-Agent": USER_AGENT } })
  })
  chain = myTurn.then(
    () => undefined,
    () => undefined,
  )
  return myTurn
}

async function queryNominatim(query: string): Promise<GeocodeHit[]> {
  const url = new URL(NOMINATIM_URL)
  url.searchParams.set("q", query)
  url.searchParams.set("format", "json")
  url.searchParams.set("limit", "5")
  url.searchParams.set("addressdetails", "1")
  const res = await rateLimitedFetch(url)
  if (!res.ok) {
    throw new Error(`Nominatim HTTP ${res.status}`)
  }
  const raw = (await res.json()) as NominatimResult[]
  return raw
    .map((r) => ({
      displayName: r.display_name,
      latitude: Number.parseFloat(r.lat),
      longitude: Number.parseFloat(r.lon),
      type: r.type,
    }))
    .filter(
      (r) => Number.isFinite(r.latitude) && Number.isFinite(r.longitude),
    )
}

const cache = new Map<
  string,
  { at: number; data: GeocodeHit[]; queryUsed: string | null }
>()

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const q = (searchParams.get("q") ?? "").trim()
  if (q.length < 3) {
    return NextResponse.json(
      { success: false, error: "Query troppo corta (min 3 caratteri)" },
      { status: 400 },
    )
  }

  const key = q.toLowerCase()
  const now = Date.now()
  const cached = cache.get(key)
  if (cached && now - cached.at < CACHE_TTL_MS) {
    return NextResponse.json({
      success: true,
      data: cached.data,
      queryUsed: cached.queryUsed,
    })
  }

  const variants = generateVariants(q)
  let chosen: { data: GeocodeHit[]; queryUsed: string } | null = null
  for (const variant of variants) {
    try {
      const data = await queryNominatim(variant)
      if (data.length > 0) {
        chosen = { data, queryUsed: variant }
        break
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Errore Nominatim"
      return NextResponse.json(
        { success: false, error: message },
        { status: 502 },
      )
    }
  }

  if (!chosen) {
    cache.set(key, { at: now, data: [], queryUsed: null })
    return NextResponse.json({ success: true, data: [], queryUsed: null })
  }

  cache.set(key, {
    at: now,
    data: chosen.data,
    queryUsed: chosen.queryUsed,
  })
  return NextResponse.json({
    success: true,
    data: chosen.data,
    queryUsed: chosen.queryUsed,
  })
}
