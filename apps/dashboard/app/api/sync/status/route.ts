import { NextResponse } from "next/server"

/**
 * VERSIONE DEMO STATICA.
 *
 * Nessun worker reale: restituiamo uno stato "online" con un ultimo sync
 * recente, così l'header mostra il badge verde come in produzione.
 */
export async function GET() {
  const now = Date.now()
  const finishedAt = new Date(now - 18 * 60 * 1000)
  const startedAt = new Date(finishedAt.getTime() - 12 * 1000)
  return NextResponse.json({
    offline: false,
    schedule: "*/15 * * * *",
    isRunning: false,
    runCount: 96,
    lastSync: {
      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),
      durationMs: 12000,
      success: true,
      counts: { apartments: 16, bookings: 42, cleanings: 23 },
      warnings: 0,
    },
  })
}
