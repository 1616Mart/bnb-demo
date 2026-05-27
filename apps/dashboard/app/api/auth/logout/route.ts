import { cookies } from "next/headers"
import { NextResponse } from "next/server"

const AUTH_COOKIE = "dashboard-auth"

export async function POST() {
  const store = await cookies()
  store.set({
    name: AUTH_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  })
  return NextResponse.json({ success: true })
}
