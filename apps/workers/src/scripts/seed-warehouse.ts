import { config as loadEnv } from "dotenv"
import { fileURLToPath } from "node:url"
import { dirname, resolve } from "node:path"

import { PrismaClient } from "@bnb-ops/db"

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(__dirname, "../../.env") })

const prisma = new PrismaClient()

async function main() {
  const NAME = "Magazziniere Test"
  const existing = await prisma.warehouse.findFirst({ where: { name: NAME } })
  if (existing) {
    console.log(`Magazziniere "${NAME}" già presente (id=${existing.id}). Skip.`)
    return
  }
  const w = await prisma.warehouse.create({
    data: {
      name: NAME,
      phone: null,
      active: true,
    },
  })
  console.log(`✅ Creato magazziniere "${w.name}" (id=${w.id}).`)
  console.log("Ora lancia `pnpm generate-warehouse-pins` per assegnargli un PIN.")
}

main()
  .catch((err) => {
    console.error("Errore:", err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
