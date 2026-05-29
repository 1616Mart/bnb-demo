import { NextResponse } from "next/server"

import { prisma } from "@/lib/prisma"
import { revalidateWarehouse } from "@/lib/revalidate"
import { warehouseSchema } from "@/lib/schemas/warehouse"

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

  const parsed = warehouseSchema.safeParse(body)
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
    const w = await prisma.warehouse.create({
      data: {
        name: data.name,
        phone: data.phone ?? null,
        active: data.active,
      },
    })
    revalidateWarehouse()
    return NextResponse.json({
      success: true,
      data: { id: w.id, name: w.name },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
