import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"

import { prisma } from "@/lib/prisma"

type RouteContext = { params: Promise<{ id: string }> }

export async function PATCH(_request: Request, { params }: RouteContext) {
  const { id } = await params
  try {
    const existing = await prisma.alert.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Alert non trovato" },
        { status: 404 },
      )
    }
    await prisma.alert.update({
      where: { id },
      data: {
        acknowledged: true,
        acknowledgedAt: new Date(),
        acknowledgedBy: "dashboard",
      },
    })
    revalidatePath("/alerts")
    return NextResponse.json({ success: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
