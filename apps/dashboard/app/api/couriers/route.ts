import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { revalidateCouriers } from "@/lib/revalidate"
import { courierSchema } from "@/lib/schemas/courier"

export async function GET() {
  const couriers = await prisma.courier.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      phone: true,
      pin: true,
      telegramChatId: true,
      active: true,
    },
  })
  return NextResponse.json({ success: true, data: couriers })
}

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
  const parsed = courierSchema.safeParse(body)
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
    const c = await prisma.courier.create({
      data: {
        name: data.name,
        phone: data.phone ?? null,
        active: data.active,
      },
    })
    revalidateCouriers()
    return NextResponse.json({
      success: true,
      data: { id: c.id, name: c.name },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
