import { config as loadEnv } from "dotenv"
import { fileURLToPath } from "node:url"
import { dirname, resolve } from "node:path"

import { PrismaClient } from "@bnb-ops/db"

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(__dirname, "../../.env") })

const prisma = new PrismaClient()
const MAX_ATTEMPTS = 30

const SEED_NAMES = ["Fattorino 1", "Fattorino 2", "Fattorino 3"] as const

function randomPin(): string {
  return String(Math.floor(100_000 + Math.random() * 900_000))
}

async function findFreePin(used: Set<string>): Promise<string> {
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const pin = randomPin()
    if (used.has(pin)) continue
    const existing = await prisma.courier.findUnique({
      where: { pin },
      select: { id: true },
    })
    if (!existing) {
      used.add(pin)
      return pin
    }
    used.add(pin)
  }
  throw new Error("PIN libero non trovato in " + MAX_ATTEMPTS + " tentativi")
}

async function main() {
  const used = new Set<string>()
  console.log("Seed courier di test...\n")

  for (const name of SEED_NAMES) {
    const existing = await prisma.courier.findFirst({
      where: { name },
      select: { id: true, pin: true },
    })
    if (existing) {
      console.log(
        `  ${name.padEnd(15)} → già esistente (PIN ${existing.pin ?? "—"})`,
      )
      if (existing.pin) used.add(existing.pin)
      continue
    }
    const pin = await findFreePin(used)
    await prisma.courier.create({
      data: { name, pin, active: true },
    })
    console.log(`  ${name.padEnd(15)} → PIN ${pin}`)
  }

  console.log("\n✅ Seed completato.")
}

main()
  .catch((err) => {
    console.error("Errore:", err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
