import { NextResponse } from "next/server"

/**
 * VERSIONE DEMO STATICA.
 *
 * Nessun worker reale: la sincronizzazione è disattivata. La UI mostra un
 * toast informativo lato client; questo endpoint risponde in modo neutro.
 */
export async function POST() {
  return NextResponse.json(
    { success: false, error: "Funzione disponibile nella versione completa" },
    { status: 200 },
  )
}
