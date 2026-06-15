import { config as loadEnv } from "dotenv"
import { createInterface } from "node:readline/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { PrismaClient } from "@bnb-ops/db"

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(__dirname, "../../.env") })

const prisma = new PrismaClient()
const SKIP_CONFIRM = process.argv.includes("--yes") || process.argv.includes("-y")
const DRY_RUN = process.argv.includes("--dry-run")

async function confirm(prompt: string): Promise<boolean> {
  if (SKIP_CONFIRM) return true
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question(prompt)
  rl.close()
  return answer.trim().toLowerCase() === "y"
}

type DupRow = {
  id: string
  apartmentId: string
  source: string
  checkIn: Date
  checkOut: Date
  createdAt: Date
  rn: number
}

async function findDuplicateIds(): Promise<string[]> {
  const rows = await prisma.$queryRaw<DupRow[]>`
    SELECT
      id,
      "apartmentId",
      "source",
      "checkIn",
      "checkOut",
      "createdAt",
      ROW_NUMBER() OVER (
        PARTITION BY "apartmentId", "source", "checkIn", "checkOut"
        ORDER BY "createdAt" ASC, "id" ASC
      )::int AS rn
    FROM "Booking"
  `
  return rows.filter((r) => r.rn > 1).map((r) => r.id)
}

async function main() {
  console.log("=== DEDUP BOOKINGS ===")
  if (DRY_RUN) console.log("(dry-run: nessuna modifica verrà applicata)")
  console.log("")

  const [totalBefore, logicalGroupsRow] = await Promise.all([
    prisma.booking.count(),
    prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count FROM (
        SELECT 1 FROM "Booking"
        GROUP BY "apartmentId", "source", "checkIn", "checkOut"
      ) g
    `,
  ])
  const logicalGroups = Number(logicalGroupsRow[0]?.count ?? 0)
  const dupIds = await findDuplicateIds()

  console.log(`Booking totali:              ${totalBefore}`)
  console.log(`Gruppi logici distinti:      ${logicalGroups}`)
  console.log(`Booking duplicati da rimuovere: ${dupIds.length}`)
  console.log("")

  if (dupIds.length === 0) {
    console.log("Nessun duplicato trovato. Niente da fare.")
    return
  }

  const cleaningsToDelete = await prisma.cleaning.count({
    where: { bookingId: { in: dupIds } },
  })
  console.log(`Cleaning linkate a duplicati: ${cleaningsToDelete}`)
  console.log("")

  if (DRY_RUN) {
    console.log("Dry-run completato. Nessuna modifica al DB.")
    return
  }

  const ok = await confirm(
    `Sto per cancellare ${dupIds.length} booking duplicati e ${cleaningsToDelete} cleaning collegate. Continuare? (y/N) `,
  )
  if (!ok) {
    console.log("Annullato.")
    return
  }

  const BATCH = 1000
  let cleaningsDeleted = 0
  let bookingsDeleted = 0

  for (let i = 0; i < dupIds.length; i += BATCH) {
    const batch = dupIds.slice(i, i + BATCH)
    const [c, b] = await prisma.$transaction([
      prisma.cleaning.deleteMany({ where: { bookingId: { in: batch } } }),
      prisma.booking.deleteMany({ where: { id: { in: batch } } }),
    ])
    cleaningsDeleted += c.count
    bookingsDeleted += b.count
    console.log(
      `  batch ${Math.floor(i / BATCH) + 1}: -${b.count} booking, -${c.count} cleaning`,
    )
  }

  const orphanCleanings = await prisma.cleaning.deleteMany({
    where: { bookingId: { not: null }, booking: { is: null } },
  })

  const totalAfter = await prisma.booking.count()

  console.log("")
  console.log("=== REPORT FINALE ===")
  console.log(`Booking cancellati:           ${bookingsDeleted}`)
  console.log(`Cleaning cancellate:          ${cleaningsDeleted}`)
  console.log(`Cleaning orfane residue rimosse: ${orphanCleanings.count}`)
  console.log(`Booking totali prima:         ${totalBefore}`)
  console.log(`Booking totali ora:           ${totalAfter}`)
}

main()
  .catch((err) => {
    console.error("Errore:", err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
