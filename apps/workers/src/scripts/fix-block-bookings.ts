import { config as loadEnv } from "dotenv"
import { createInterface } from "node:readline/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { BookingStatus, PrismaClient } from "@bnb-ops/db"

import { BLOCK_PATTERNS, isBlockEvent } from "../lib/block-patterns.js"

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

/** First block pattern that matches the booking text, for the breakdown. */
function matchedPattern(
  summary: string | null,
  description: string | null,
): string {
  const text = `${summary ?? ""} ${description ?? ""}`.toLowerCase()
  return BLOCK_PATTERNS.find((p) => text.includes(p)) ?? "(sconosciuto)"
}

async function main() {
  console.log("=== FIX BLOCK BOOKINGS ===")
  if (DRY_RUN) console.log("(dry-run: nessuna modifica verrà applicata)")
  console.log("")

  const confirmed = await prisma.booking.findMany({
    where: { status: BookingStatus.CONFIRMED },
    select: { id: true, rawSummary: true, rawDescription: true },
  })

  const blocks = confirmed.filter((b) =>
    isBlockEvent(b.rawSummary, b.rawDescription),
  )
  const blockIds = blocks.map((b) => b.id)

  // Breakdown per pattern (primo pattern che matcha).
  const breakdown = new Map<string, number>()
  for (const b of blocks) {
    const p = matchedPattern(b.rawSummary, b.rawDescription)
    breakdown.set(p, (breakdown.get(p) ?? 0) + 1)
  }

  const cleaningsToDelete =
    blockIds.length > 0
      ? await prisma.cleaning.count({
          where: { bookingId: { in: blockIds } },
        })
      : 0

  console.log(`Booking CONFIRMED totali:        ${confirmed.length}`)
  console.log(`Booking blocco da correggere:    ${blocks.length}`)
  console.log(`Cleaning fasulle da cancellare:  ${cleaningsToDelete}`)
  console.log("")
  console.log("Breakdown per pattern:")
  for (const [pattern, count] of [...breakdown.entries()].sort(
    (a, b) => b[1] - a[1],
  )) {
    console.log(`  ${String(count).padStart(4)}  ${pattern}`)
  }
  console.log("")

  if (blocks.length === 0) {
    console.log("Nessun booking blocco trovato. Niente da fare.")
    return
  }

  if (DRY_RUN) {
    console.log("Dry-run completato: nessuna modifica applicata.")
    return
  }

  const ok = await confirm(
    `Aggiornare ${blocks.length} booking → CANCELLED e cancellare ${cleaningsToDelete} cleaning? [y/N] `,
  )
  if (!ok) {
    console.log("Annullato.")
    return
  }

  // Cleaning prima (FK), poi update booking. LinenMovement → onDelete Cascade,
  // Delivery → onDelete SetNull, quindi la delete è sicura.
  const [deleted, updated] = await prisma.$transaction([
    prisma.cleaning.deleteMany({ where: { bookingId: { in: blockIds } } }),
    prisma.booking.updateMany({
      where: { id: { in: blockIds } },
      data: { status: BookingStatus.CANCELLED },
    }),
  ])

  console.log("")
  console.log("=== REPORT ===")
  console.log(`${updated.count} booking aggiornati da CONFIRMED a CANCELLED`)
  console.log(`${deleted.count} cleaning fasulle cancellate`)
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
