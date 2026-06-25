import { NextResponse } from "next/server"

/**
 * VERSIONE DEMO STATICA.
 *
 * Nessun worker reale: la sincronizzazione iCal è disattivata. Endpoint neutro.
 */
export async function POST() {
  return NextResponse.json(
    { success: false, error: "Funzione disponibile nella versione completa" },
    { status: 200 },
  )
}
