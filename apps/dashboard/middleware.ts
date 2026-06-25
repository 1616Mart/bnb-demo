import { NextResponse, type NextRequest } from "next/server"

/**
 * VERSIONE DEMO STATICA.
 *
 * Autenticazione completamente bypassata: nessun controllo cookie, nessun
 * redirect. Ogni rotta è accessibile direttamente e porta alla dashboard.
 */
export function middleware(_request: NextRequest) {
  return NextResponse.next()
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico|.*\\.svg$|.*\\.png$).*)"],
}
