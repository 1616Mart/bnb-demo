import { BookingStatus, CleaningStatus, type IcalSource } from "@bnb-ops/db"

import { prisma } from "./airtable-sync.js"
import { fetchIcal, IcalFetchError, type RawIcalEvent } from "./ical-parser.js"
import { isBlockEvent } from "./lib/block-patterns.js"

const MAX_CONCURRENT_FEEDS = 5

export type IcalSyncResult = {
  feedsProcessed: number
  feedsFailed: number
  bookingsUpserted: number
  bookingsCancelled: number
  cleaningsCreated: number
  durationMs: number
  warnings: string[]
}

type FeedJob = {
  icalUrlId: string
  apartmentId: string
  apartmentName: string
  source: IcalSource
  url: string
}

type FeedStats = {
  upserted: number
  cancelled: number
  failed: boolean
  error?: string
}

async function processFeed(job: FeedJob, warnings: string[]): Promise<FeedStats> {
  let events: RawIcalEvent[]
  try {
    events = await fetchIcal(job.url)
  } catch (err) {
    const message =
      err instanceof IcalFetchError ? err.message : String(err)
    warnings.push(
      `[${job.source}] ${job.apartmentName} fetch failed: ${message}`,
    )
    return { upserted: 0, cancelled: 0, failed: true, error: message }
  }

  const sourceStr = job.source
  let upserted = 0

  const now = new Date()

  for (const ev of events) {
    // Blocks / owner-use / maintenance events must NOT become real bookings
    // (they would spawn fake cleanings). Treat them like cancellations.
    const isBlock = isBlockEvent(ev.summary, ev.description)
    const targetStatus: BookingStatus =
      ev.status === "CANCELLED" || isBlock
        ? BookingStatus.CANCELLED
        : BookingStatus.CONFIRMED

    try {
      await prisma.booking.upsert({
        where: {
          apartmentId_source_checkIn_checkOut: {
            apartmentId: job.apartmentId,
            source: sourceStr,
            checkIn: ev.checkIn,
            checkOut: ev.checkOut,
          },
        },
        create: {
          apartmentId: job.apartmentId,
          externalUid: ev.uid,
          source: sourceStr,
          checkIn: ev.checkIn,
          checkOut: ev.checkOut,
          status: targetStatus,
          rawSummary: ev.summary,
          rawDescription: ev.description,
          lastModified: ev.lastModified,
        },
        update: {
          externalUid: ev.uid,
          status: targetStatus,
          rawSummary: ev.summary,
          rawDescription: ev.description,
          lastModified: ev.lastModified,
        },
      })
      upserted++
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      warnings.push(
        `[${job.source}] ${job.apartmentName} upsert ${ev.uid} failed: ${message}`,
      )
    }
  }

  // Cancellation cleanup: future bookings of this apt+source that disappeared from the feed
  const feedUids = events.map((e) => e.uid)
  const cancelResult = await prisma.booking.updateMany({
    where: {
      apartmentId: job.apartmentId,
      source: sourceStr,
      status: BookingStatus.CONFIRMED,
      checkOut: { gt: now },
      externalUid: {
        notIn: feedUids.length > 0 ? feedUids : ["__none__"],
      },
    },
    data: { status: BookingStatus.CANCELLED },
  })

  return { upserted, cancelled: cancelResult.count, failed: false }
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (true) {
        const i = next++
        if (i >= items.length) return
        results[i] = await fn(items[i])
      }
    }),
  )
  return results
}

async function generateCleanings(warnings: string[]): Promise<number> {
  const now = new Date()
  const futureConfirmed = await prisma.booking.findMany({
    where: {
      status: BookingStatus.CONFIRMED,
      checkOut: { gt: now },
    },
    select: {
      id: true,
      apartmentId: true,
      checkOut: true,
      cleaning: { select: { id: true } },
    },
  })

  let created = 0
  for (const booking of futureConfirmed) {
    if (booking.cleaning) continue
    try {
      await prisma.cleaning.create({
        data: {
          apartmentId: booking.apartmentId,
          bookingId: booking.id,
          scheduledFor: booking.checkOut,
          status: CleaningStatus.SCHEDULED,
        },
      })
      created++
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      warnings.push(`Cleaning create failed for booking ${booking.id}: ${message}`)
    }
  }
  return created
}

export async function runIcalSync(): Promise<IcalSyncResult> {
  const start = Date.now()
  const warnings: string[] = []
  console.log("=== iCal sync ===")

  const icalUrls = await prisma.icalUrl.findMany({
    where: { active: true },
    include: {
      apartment: { select: { id: true, name: true, active: true } },
    },
  })
  const activeFeeds = icalUrls.filter((u) => u.apartment.active)

  console.log(`  ${activeFeeds.length} active iCal feeds to process`)

  const jobs: FeedJob[] = activeFeeds.map((u) => ({
    icalUrlId: u.id,
    apartmentId: u.apartmentId,
    apartmentName: u.apartment.name,
    source: u.source,
    url: u.url,
  }))

  const stats = await runWithConcurrency(jobs, MAX_CONCURRENT_FEEDS, (job) =>
    processFeed(job, warnings),
  )

  const feedsFailed = stats.filter((s) => s.failed).length
  const feedsProcessed = stats.length - feedsFailed
  const bookingsUpserted = stats.reduce((acc, s) => acc + s.upserted, 0)
  const bookingsCancelled = stats.reduce((acc, s) => acc + s.cancelled, 0)

  console.log(
    `  feeds: ${feedsProcessed} ok, ${feedsFailed} failed. ` +
      `bookings: ${bookingsUpserted} upserted, ${bookingsCancelled} cancelled.`,
  )

  const cleaningsCreated = await generateCleanings(warnings)
  console.log(`  ${cleaningsCreated} new cleanings scheduled`)

  const durationMs = Date.now() - start
  console.log(`=== iCal sync complete in ${(durationMs / 1000).toFixed(1)}s ===`)

  if (warnings.length > 0) {
    console.log(`Warnings (${warnings.length}):`)
    for (const w of warnings) console.log(`  - ${w}`)
  }

  return {
    feedsProcessed,
    feedsFailed,
    bookingsUpserted,
    bookingsCancelled,
    cleaningsCreated,
    durationMs,
    warnings,
  }
}
