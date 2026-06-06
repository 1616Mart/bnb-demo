import { config as loadEnv } from "dotenv"
import { createInterface } from "node:readline/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { PrismaClient } from "@bnb-ops/db"

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(__dirname, "../../.env") })

const prisma = new PrismaClient()
const SKIP_CONFIRM = process.argv.includes("--yes") || process.argv.includes("-y")

async function confirm(prompt: string): Promise<boolean> {
  if (SKIP_CONFIRM) return true
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question(prompt)
  rl.close()
  return answer.trim().toLowerCase() === "y"
}

async function main() {
  const [zoneCount, cleanerZoneCount, apartmentWithZone] = await Promise.all([
    prisma.zone.count(),
    prisma.cleanerZone.count(),
    prisma.apartment.count({ where: { zoneId: { not: null } } }),
  ])

  console.log("=== CLEANUP ZONE TEST ===")
  console.log("")
  console.log(`Zone esistenti:           ${zoneCount}`)
  console.log(`CleanerZone esistenti:    ${cleanerZoneCount}`)
  console.log(`Apartment con zoneId:     ${apartmentWithZone}`)
  console.log("")
  console.log("Operazione:")
  console.log("  1. UPDATE Apartment SET zoneId = NULL")
  console.log("  2. DELETE FROM CleanerZone")
  console.log("  3. DELETE FROM Zone")
  console.log("")

  const ok = await confirm(
    "Sto per cancellare TUTTE le Zone e CleanerZone esistenti. Continuare? (y/N) ",
  )
  if (!ok) {
    console.log("Annullato.")
    process.exit(0)
  }

  const [aptUpdated, cleanerZoneDeleted, zoneDeleted] = await prisma.$transaction([
    prisma.apartment.updateMany({
      where: { zoneId: { not: null } },
      data: { zoneId: null },
    }),
    prisma.cleanerZone.deleteMany({}),
    prisma.zone.deleteMany({}),
  ])

  console.log("")
  console.log(
    `✅ Cancellate ${zoneDeleted.count} zone, ${cleanerZoneDeleted.count} cleanerzone, ${aptUpdated.count} apt zoneId rimossi.`,
  )
}

main()
  .catch((err) => {
    console.error("Errore:", err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
