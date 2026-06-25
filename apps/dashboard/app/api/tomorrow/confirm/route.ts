import { NextResponse } from "next/server"

/**
 * VERSIONE DEMO STATICA.
 *
 * L'invio delle notifiche (Telegram via worker) è disattivato. La UI mostra un
 * toast informativo lato client; questo endpoint risponde in modo neutro.
 */
export async function POST() {
  return NextResponse.json(
    { success: false, error: "Funzione disponibile nella versione completa" },
    { status: 200 },
  )
}
