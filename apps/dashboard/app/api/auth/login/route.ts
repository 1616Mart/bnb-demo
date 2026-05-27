import { cookies } from "next/headers"
import { NextResponse } from "next/server"

const AUTH_COOKIE = "dashboard-auth"
const SEVEN_DAYS_SECONDS = 60 * 60 * 24 * 7

export async function POST(request: Request) {
  const expected = process.env.DASHBOARD_PASSWORD
  if (!expected) {
    return NextResponse.json(
      { error: "DASHBOARD_PASSWORD non configurato" },
      { status: 500 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Body non valido" }, { status: 400 })
  }

  const password =
    body && typeof body === "object" && "password" in body
      ? (body as { password: unknown }).password
      : undefined

  if (typeof password !== "string" || password.length === 0) {
    return NextResponse.json(
      { error: "Password mancante" },
      { status: 400 },
    )
  }

  if (password !== expected) {
    return NextResponse.json({ error: "Password errata" }, { status: 401 })
  }

  const store = await cookies()
  store.set({
    name: AUTH_COOKIE,
    value: "1",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SEVEN_DAYS_SECONDS,
  })

  return NextResponse.json({ success: true })
}
