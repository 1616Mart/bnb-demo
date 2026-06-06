import { config as loadEnv } from "dotenv"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { GeocodeStatus, PrismaClient } from "@bnb-ops/db"

import { geocodeAddress, zoneNameToBBoxKey } from "../lib/geocoding.js"

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(__dirname, "../../.env") })

const prisma = new PrismaClient()
const DRY_RUN = process.argv.includes("--dry-run")

async function main(): Promise<void> {
  const pending = await prisma.apartment.findMany({
    where: { geocodeStatus: GeocodeStatus.PENDING },
    select: {
      id: true,
      name: true,
      address: true,
      zone: { select: { name: true } },
    },
    orderBy: { name: "asc" },
  })

  if (pending.length === 0) {
    console.log("Nessun apt PENDING.")
    return
  }

  console.log(
    `Geocoding ${pending.length} apt pending...${DRY_RUN ? " (DRY-RUN)" : ""}`,
  )

  let okCount = 0
  let needsReviewCount = 0
  let failedCount = 0

  for (let i = 0; i < pending.length; i++) {
    const apt = pending[i]!
    console.log(`\n[${i + 1}/${pending.length}] ${apt.address}`)

    const city = zoneNameToBBoxKey(apt.zone?.name)
    const result = await geocodeAddress({
      address: apt.address,
      city,
      onAttempt: (query, found) => {
        console.log(`  query: "${query}"`)
        if (!found) console.log(`  ✗ nessun risultato`)
      },
    })

    if (result.status === "FAILED") {
      console.log(`  status=FAILED (${result.reason})`)
      failedCount++
      if (!DRY_RUN) {
        await prisma.apartment.update({
          where: { id: apt.id },
          data: { geocodeStatus: GeocodeStatus.FAILED },
        })
      }
      continue
    }

    const status =
      result.status === "OK" ? GeocodeStatus.OK : GeocodeStatus.NEEDS_REVIEW
    console.log(
      `  ✓ trovato (${result.latitude}, ${result.longitude}) → status=${status} [${result.displayName}]`,
    )
    if (status === GeocodeStatus.OK) okCount++
    else needsReviewCount++

    if (!DRY_RUN) {
      await prisma.apartment.update({
        where: { id: apt.id },
        data: {
          latitude: result.latitude,
          longitude: result.longitude,
          geocodeStatus: status,
        },
      })
    }
  }

  console.log(`\nGeocodificati: ${okCount + needsReviewCount}/${pending.length}`)
  console.log(`  OK:            ${okCount}`)
  console.log(`  NEEDS_REVIEW:  ${needsReviewCount}`)
  console.log(`  FAILED:        ${failedCount}`)
  if (DRY_RUN) {
    console.log("\nDRY-RUN: nessuna modifica scritta su DB.")
  }
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
