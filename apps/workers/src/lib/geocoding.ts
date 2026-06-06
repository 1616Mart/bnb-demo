export type GeocodingResult =
  | {
      status: "OK"
      latitude: number
      longitude: number
      displayName: string
    }
  | {
      status: "NEEDS_REVIEW"
      latitude: number
      longitude: number
      displayName: string
      reason: string
    }
  | {
      status: "FAILED"
      reason: string
    }

type NominatimResult = {
  lat: string
  lon: string
  display_name: string
}

const ADDRESS_OVERRIDES: Record<string, string> = {
  "via d'orenigo": "via d'orsenigo",
  "via de cristoferis": "via de cristoforis",
  "via battista derolandi": "via giovanni battista de rolandi",
  "via pizzolbasso": "via francesco pizzolpasso",
  "viale montegrappa": "viale monte grappa",
}

const REFUSO_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bmnza\b/gi, "Monza"],
  [/\bgiangaleazzo\b/gi, "Gian Galeazzo"],
]

const SUFFIX_PATTERNS: RegExp[] = [
  /\bappartamento\b\s*\d*/gi,
  /\bapp\b\s+[a-z0-9]+/gi,
  /\bcamera\b\s*\d*/gi,
  /\bscala\b\s+[a-z0-9]+/gi,
  /\bpiano\s+terra\b/gi,
  /\blavi\s+home\b/gi,
  /\bdany\b/gi,
  /\bred\b/gi,
  /\bada\b/gi,
  /\bmargherita\b/gi,
  /\biago\b/gi,
  /\bluna\b/gi,
]

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
const USER_AGENT = "bnb-ops-geocoder/1.0 (uso interno)"
const REQUEST_INTERVAL_MS = 1100

type BBox = {
  latMin: number
  latMax: number
  lonMin: number
  lonMax: number
}

export const COMUNE_BBOXES: Record<string, BBox> = {
  Milano: { latMin: 45.385, latMax: 45.540, lonMin: 9.040, lonMax: 9.285 },
  Monza: { latMin: 45.555, latMax: 45.615, lonMin: 9.220, lonMax: 9.310 },
  Saronno: { latMin: 45.615, latMax: 45.650, lonMin: 9.020, lonMax: 9.090 },
  "Paderno Dugnano": {
    latMin: 45.55,
    latMax: 45.6,
    lonMin: 9.14,
    lonMax: 9.21,
  },
  "Bovisio-Masciago": {
    latMin: 45.595,
    latMax: 45.625,
    lonMin: 9.135,
    lonMax: 9.175,
  },
  "Sesto San Giovanni": {
    latMin: 45.51,
    latMax: 45.56,
    lonMin: 9.215,
    lonMax: 9.27,
  },
  Corsico: { latMin: 45.42, latMax: 45.45, lonMin: 9.085, lonMax: 9.135 },
  Pero: { latMin: 45.5, latMax: 45.525, lonMin: 9.06, lonMax: 9.12 },
  // Baggio è un quartiere di Milano, lasciato come fallback per match diretti
  Baggio: { latMin: 45.44, latMax: 45.47, lonMin: 9.05, lonMax: 9.11 },
  Rozzano: { latMin: 45.37, latMax: 45.41, lonMin: 9.14, lonMax: 9.2 },
  Basiglio: { latMin: 45.330, latMax: 45.400, lonMin: 9.150, lonMax: 9.230 },
}

const ZONE_TO_BBOX_KEY: Record<string, string> = {
  Milano: "Milano",
  Basiglio: "Basiglio",
  "Paderno Dugnano": "Paderno Dugnano",
  "Bovisio Masciago": "Bovisio-Masciago",
  Rozzano: "Rozzano",
  Baggio: "Baggio",
  Saronno: "Saronno",
  Corsico: "Corsico",
  Pero: "Pero",
  Monza: "Monza",
  "Sesto San Giovanni": "Sesto San Giovanni",
}

export function zoneNameToBBoxKey(
  zoneName: string | null | undefined,
): string {
  if (!zoneName) return "Milano"
  return ZONE_TO_BBOX_KEY[zoneName] ?? "Milano"
}

export function isInBBox(lat: number, lon: number, city: string): boolean {
  const bbox = COMUNE_BBOXES[city]
  if (!bbox) return true // città non in lista: skip check (no false positives)
  return (
    lat >= bbox.latMin &&
    lat <= bbox.latMax &&
    lon >= bbox.lonMin &&
    lon <= bbox.lonMax
  )
}

function displayNameContainsExpectedCity(
  displayName: string,
  city: string,
): boolean {
  return displayName.toLowerCase().includes(city.toLowerCase())
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function collapseSpaces(s: string): string {
  return s.replace(/\s+/g, " ").trim()
}

function applyOverrides(address: string): string {
  let out = collapseSpaces(address)
  for (const [from, to] of Object.entries(ADDRESS_OVERRIDES)) {
    if (out.toLowerCase().includes(from)) {
      const re = new RegExp(escapeRegex(from), "gi")
      out = out.replace(re, to)
    }
  }
  return out
}

function applyRefusi(address: string): string {
  let out = address
  for (const [re, to] of REFUSO_REPLACEMENTS) {
    out = out.replace(re, to)
  }
  return out
}

function stripSuffixes(address: string): string {
  let out = address
  for (const re of SUFFIX_PATTERNS) {
    out = out.replace(re, " ")
  }
  return collapseSpaces(out)
}

export function detectCity(address: string): string {
  return /\bmonza\b/i.test(address) ? "Monza" : "Milano"
}

function stripCity(address: string, city: string): string {
  const re = new RegExp(`\\b${escapeRegex(city)}\\b`, "gi")
  return collapseSpaces(address.replace(re, " "))
}

export function buildQueries(
  rawAddress: string,
  city: string,
): string[] {
  const overridden = applyOverrides(rawAddress)
  const overriddenRefusi = applyRefusi(overridden)
  const stripped = stripSuffixes(overriddenRefusi)
  const strippedNoCity = stripCity(stripped, city)
  const original = collapseSpaces(rawAddress)
  const originalNoCity = stripCity(original, city)

  const candidates = [strippedNoCity, originalNoCity, stripped, original]
  const queries: string[] = []
  const seen = new Set<string>()
  for (const c of candidates) {
    if (!c) continue
    const q = `${c}, ${city}, Italia`
    const key = q.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    queries.push(q)
  }
  return queries
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

// Mutex/serializzazione: ogni chiamata a rateLimitedFetch si appende
// in coda al "chain" globale; la prossima parte solo dopo che la
// precedente ha rispettato l'intervallo minimo di 1100ms.
let lastRequestAt = 0
let chain: Promise<void> = Promise.resolve()

async function rateLimitedFetch(
  query: string,
): Promise<NominatimResult | null> {
  const myTurn = chain.then(async () => {
    const elapsed = Date.now() - lastRequestAt
    if (lastRequestAt > 0 && elapsed < REQUEST_INTERVAL_MS) {
      await sleep(REQUEST_INTERVAL_MS - elapsed)
    }
    lastRequestAt = Date.now()
    const url = new URL(NOMINATIM_URL)
    url.searchParams.set("q", query)
    url.searchParams.set("format", "json")
    url.searchParams.set("limit", "1")
    url.searchParams.set("addressdetails", "1")
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
    })
    if (!res.ok) return null
    const arr = (await res.json()) as NominatimResult[]
    return arr.length > 0 ? arr[0]! : null
  })
  // Mantieni il chain attivo anche su errore, ma propaga il risultato.
  chain = myTurn.then(
    () => undefined,
    () => undefined,
  )
  return myTurn
}

export async function geocodeAddress(input: {
  address: string
  city?: string
  onAttempt?: (query: string, found: boolean) => void
}): Promise<GeocodingResult> {
  const city = input.city ?? detectCity(input.address)
  const queries = buildQueries(input.address, city)
  if (queries.length === 0) {
    return { status: "FAILED", reason: "indirizzo vuoto" }
  }
  for (const q of queries) {
    let result: NominatimResult | null
    try {
      result = await rateLimitedFetch(q)
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err)
      input.onAttempt?.(q, false)
      return { status: "FAILED", reason }
    }
    const found = result != null
    input.onAttempt?.(q, found)
    if (result) {
      const lat = Number.parseFloat(result.lat)
      const lon = Number.parseFloat(result.lon)
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
      const display = result.display_name
      const inBBox = isInBBox(lat, lon, city)
      const displayHasCity = displayNameContainsExpectedCity(display, city)
      if (inBBox && displayHasCity) {
        return {
          status: "OK",
          latitude: lat,
          longitude: lon,
          displayName: display,
        }
      }
      return {
        status: "NEEDS_REVIEW",
        latitude: lat,
        longitude: lon,
        displayName: display,
        reason: inBBox
          ? `display_name non contiene città attesa (${city}): ${display}`
          : `coordinate fuori bbox di ${city}: lat=${lat}, lon=${lon}`,
      }
    }
  }
  return { status: "FAILED", reason: "nessun risultato Nominatim" }
}
