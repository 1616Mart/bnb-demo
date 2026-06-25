import { cookies } from "next/headers"
import { NextResponse } from "next/server"

const AUTH_COOKIE = "dashboard-auth"
const SEVEN_DAYS_SECONDS = 60 * 60 * 24 * 7

/**
 * VERSIONE DEMO STATICA.
 *
 * Login bypassato: qualsiasi password (anche vuota o assente) viene SEMPRE
 * accettata e porta alla dashboard. Nessun controllo su DASHBOARD_PASSWORD,
 * nessuna dipendenza da variabili d'ambiente. Il body della richiesta viene
 * ignorato; il cookie di sessione viene comunque impostato per coerenza con
 * il logout.
 */
export async function POST() {
  const store = await cookies()
  store.set({
    name: AUTH_COOKIE,
    value: "1",
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: SEVEN_DAYS_SECONDS,
  })

  return NextResponse.json({ success: true })
}
