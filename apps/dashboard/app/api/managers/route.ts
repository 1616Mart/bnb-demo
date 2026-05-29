import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { revalidateManagers } from "@/lib/revalidate"
import { managerSchema } from "@/lib/schemas/manager"

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { success: false, error: "Body non valido" },
      { status: 400 },
    )
  }
  const parsed = managerSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: "Validazione fallita",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    )
  }
  const data = parsed.data
  try {
    const m = await prisma.manager.create({
      data: {
        name: data.name,
        phone: data.phone ?? null,
        active: data.active,
      },
    })
    revalidateManagers()
    return NextResponse.json({
      success: true,
      data: { id: m.id, name: m.name },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
