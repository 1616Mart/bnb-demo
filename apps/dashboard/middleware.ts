import { NextResponse, type NextRequest } from "next/server"

const AUTH_COOKIE = "dashboard-auth"

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (pathname === "/login" || pathname === "/api/auth/login") {
    return NextResponse.next()
  }

  const hasAuth = request.cookies.get(AUTH_COOKIE)?.value === "1"
  if (!hasAuth) {
    const url = request.nextUrl.clone()
    url.pathname = "/login"
    url.search = ""
    return NextResponse.redirect(url)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico|.*\\.svg$|.*\\.png$).*)"],
}
