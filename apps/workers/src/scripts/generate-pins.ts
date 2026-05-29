import { config as loadEnv } from "dotenv"
import { fileURLToPath } from "node:url"
import { dirname, resolve } from "node:path"

import { PrismaClient } from "@bnb-ops/db"

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(__dirname, "../../.env") })

const prisma = new PrismaClient()

const MAX_ATTEMPTS = 30

function randomPin(): string {
  return String(Math.floor(100_000 + Math.random() * 900_000))
}

async function findFreePin(used: Set<string>): Promise<string> {
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const pin = randomPin()
    if (used.has(pin)) continue
    const existing = await prisma.cleaner.findUnique({
      where: { pin },
      select: { id: true },
    })
    if (!existing) {
      used.add(pin)
      return pin
    }
    used.add(pin)
  }
  throw new Error("Impossibile trovare un PIN libero in " + MAX_ATTEMPTS + " tentativi")
}

async function main() {
  const cleaners = await prisma.cleaner.findMany({
    where: { pin: null, active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })

  if (cleaners.length === 0) {
    console.log("Tutti i cleaner attivi hanno già un PIN.")
    return
  }

  const used = new Set<string>()
  console.log(`Generazione PIN per ${cleaners.length} cleaner...`)
  console.log("")

  for (const cleaner of cleaners) {
    const pin = await findFreePin(used)
    await prisma.cleaner.update({
      where: { id: cleaner.id },
      data: { pin },
    })
    console.log(`  ${cleaner.name.padEnd(30)} → ${pin}`)
  }

  console.log("")
  console.log(`✅ ${cleaners.length} PIN generati.`)
}

main()
  .catch((err) => {
    console.error("Errore:", err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
