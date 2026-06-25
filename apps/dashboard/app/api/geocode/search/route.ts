import { NextResponse } from "next/server"

/**
 * VERSIONE DEMO STATICA.
 *
 * Nessuna chiamata esterna (Nominatim/OpenStreetMap): restituiamo alcuni
 * risultati finti plausibili a Roma, così la ricerca indirizzo sulla mappa
 * resta interattiva senza dipendenze di rete.
 */
type GeocodeHit = {
  displayName: string
  latitude: number
  longitude: number
  type?: string
}

const DEMO_HITS: GeocodeHit[] = [
  { displayName: "Via del Corso, Centro Storico, Roma, RM, Lazio, Italia", latitude: 41.9009, longitude: 12.4795, type: "road" },
  { displayName: "Piazza Navona, Centro Storico, Roma, RM, Lazio, Italia", latitude: 41.8992, longitude: 12.4731, type: "square" },
  { displayName: "Via della Lungaretta, Trastevere, Roma, RM, Lazio, Italia", latitude: 41.889, longitude: 12.469, type: "road" },
  { displayName: "Via Cola di Rienzo, Prati, Roma, RM, Lazio, Italia", latitude: 41.9075, longitude: 12.4625, type: "road" },
  { displayName: "Via Marmorata, Testaccio, Roma, RM, Lazio, Italia", latitude: 41.8782, longitude: 12.476, type: "road" },
]

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const q = (searchParams.get("q") ?? "").trim()
  if (q.length < 3) {
    return NextResponse.json(
      { success: false, error: "Query troppo corta (min 3 caratteri)" },
      { status: 400 },
    )
  }
  return NextResponse.json({
    success: true,
    data: DEMO_HITS,
    queryUsed: `${q}, Italia`,
  })
}
