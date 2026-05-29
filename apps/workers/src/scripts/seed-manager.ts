import { config as loadEnv } from "dotenv"
import { fileURLToPath } from "node:url"
import { dirname, resolve } from "node:path"

import { PrismaClient } from "@bnb-ops/db"

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(__dirname, "../../.env") })

const prisma = new PrismaClient()

async function main() {
  const NAME = "Manager Test"
  const existing = await prisma.manager.findFirst({ where: { name: NAME } })
  if (existing) {
    console.log(`Manager "${NAME}" già presente (id=${existing.id}). Skip.`)
    return
  }
  const m = await prisma.manager.create({
    data: { name: NAME, phone: null, active: true },
  })
  console.log(`✅ Creato manager "${m.name}" (id=${m.id}).`)
  console.log("Ora lancia `pnpm generate-manager-pins` per assegnargli un PIN.")
}

main()
  .catch((err) => {
    console.error("Errore:", err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
