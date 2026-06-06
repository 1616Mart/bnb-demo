import { config as loadEnv } from "dotenv"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { GeocodeStatus, PrismaClient } from "@bnb-ops/db"

import {
  COMUNE_BBOXES,
  isInBBox,
  zoneNameToBBoxKey,
} from "../lib/geocoding.js"

const __dirname = dirname(fileURLToPath(import.meta.url))
loadEnv({ path: resolve(__dirname, "../../.env") })

const prisma = new PrismaClient()
const DRY_RUN = process.argv.includes("--dry-run")

async function main(): Promise<void> {
  const apartments = await prisma.apartment.findMany({
    where: {
      geocodeStatus: GeocodeStatus.OK,
      latitude: { not: null },
      longitude: { not: null },
    },
    select: {
      id: true,
      name: true,
      address: true,
      latitude: true,
      longitude: true,
      zone: { select: { name: true } },
    },
    orderBy: { name: "asc" },
  })

  console.log(
    `Apt OK con coordinate: ${apartments.length}${DRY_RUN ? " (DRY-RUN)" : ""}`,
  )

  let inBoxCount = 0
  let outlierCount = 0
  let unknownCityCount = 0
  const outliers: Array<{
    id: string
    name: string
    city: string
    zoneName: string | null
    lat: number
    lon: number
  }> = []
  const unknownCities: Array<{
    name: string
    city: string
    zoneName: string | null
  }> = []

  for (const apt of apartments) {
    if (apt.latitude === null || apt.longitude === null) continue
    const zoneName = apt.zone?.name ?? null
    const city = zoneNameToBBoxKey(zoneName)
    if (!COMUNE_BBOXES[city]) {
      unknownCityCount++
      unknownCities.push({ name: apt.name, city, zoneName })
      continue
    }
    if (isInBBox(apt.latitude, apt.longitude, city)) {
      inBoxCount++
      continue
    }
    outlierCount++
    outliers.push({
      id: apt.id,
      name: apt.name,
      city,
      zoneName,
      lat: apt.latitude,
      lon: apt.longitude,
    })
  }

  if (outliers.length > 0) {
    console.log(`\n=== OUTLIERS (n=${outliers.length}) ===`)
    for (const o of outliers) {
      console.log(
        `  ${o.name} → zone="${o.zoneName ?? "(none)"}", city atteso=${o.city}, lat=${o.lat}, lon=${o.lon}`,
      )
    }
  }

  if (unknownCities.length > 0) {
    console.log(
      `\n=== SKIPPED no-bbox (n=${unknownCities.length}) — città non in lista bbox ===`,
    )
    for (const u of unknownCities) {
      console.log(
        `  ${u.name} → zone="${u.zoneName ?? "(none)"}", city="${u.city}"`,
      )
    }
  }

  if (!DRY_RUN && outliers.length > 0) {
    for (const o of outliers) {
      await prisma.apartment.update({
        where: { id: o.id },
        data: {
          latitude: null,
          longitude: null,
          geocodeStatus: GeocodeStatus.PENDING,
        },
      })
    }
  }

  console.log(`\nApt OK confermati in-bbox: ${inBoxCount}`)
  console.log(`Apt outliers ${DRY_RUN ? "" : "resettati"}: ${outlierCount}`)
  console.log(`Apt skippati (city non in bbox): ${unknownCityCount}`)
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
