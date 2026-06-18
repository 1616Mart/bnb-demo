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
    const existing = await prisma.host.findUnique({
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
  const hosts = await prisma.host.findMany({
    where: { pin: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })
  if (hosts.length === 0) {
    console.log("Tutti gli host hanno già un PIN.")
    return
  }
  const used = new Set<string>()
  console.log(`Generazione PIN per ${hosts.length} host...\n`)
  for (const h of hosts) {
    const pin = await findFreePin(used)
    await prisma.host.update({ where: { id: h.id }, data: { pin } })
    console.log(`  ${h.name.padEnd(30)} → ${pin}`)
  }
  console.log(`\n✅ ${hosts.length} PIN generati.`)
}

main()
  .catch((err) => {
    console.error("Errore:", err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
