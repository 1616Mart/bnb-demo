import { NextResponse } from "next/server"
import { Prisma } from "@prisma/client"

import { prisma } from "@/lib/prisma"
import { revalidateCouriers } from "@/lib/revalidate"

const MAX_ATTEMPTS = 30

function randomPin(): string {
  return String(Math.floor(100_000 + Math.random() * 900_000))
}

async function generateUniqueCourierPin(): Promise<string> {
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const pin = randomPin()
    const existing = await prisma.courier.findUnique({
      where: { pin },
      select: { id: true },
    })
    if (!existing) return pin
  }
  throw new Error("PIN libero non trovato")
}

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(_request: Request, { params }: RouteContext) {
  const { id } = await params
  const courier = await prisma.courier.findUnique({
    where: { id },
    select: { id: true, name: true },
  })
  if (!courier) {
    return NextResponse.json(
      { success: false, error: "Fattorino non trovato" },
      { status: 404 },
    )
  }

  try {
    const pin = await generateUniqueCourierPin()
    const updated = await prisma.courier.update({
      where: { id },
      data: { pin, telegramChatId: null },
      select: { id: true, name: true, pin: true },
    })
    revalidateCouriers()
    return NextResponse.json({ success: true, data: updated })
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return NextResponse.json(
        { success: false, error: "Collisione PIN, riprova" },
        { status: 409 },
      )
    }
    const message = err instanceof Error ? err.message : "Errore DB"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    )
  }
}
