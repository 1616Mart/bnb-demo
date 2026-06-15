-- Step 1: identify duplicate Booking rows.
-- For each (apartmentId, source, checkIn, checkOut) group, keep the oldest row
-- (createdAt ASC, id ASC as deterministic tiebreaker). Everything else is a duplicate.
CREATE TEMP TABLE _booking_dups AS
SELECT id
FROM (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY "apartmentId", "source", "checkIn", "checkOut"
      ORDER BY "createdAt" ASC, "id" ASC
    ) AS rn
  FROM "Booking"
) ranked
WHERE rn > 1;

-- Step 2: delete cleanings tied to the duplicate bookings BEFORE removing the
-- bookings themselves. The Cleaning.bookingId FK is ON DELETE SET NULL (Prisma
-- default for optional relations), so without this step deleted-duplicate
-- cleanings would survive with bookingId=NULL.
DELETE FROM "Cleaning"
WHERE "bookingId" IN (SELECT id FROM _booking_dups);

-- Step 3: delete the duplicate bookings.
DELETE FROM "Booking"
WHERE id IN (SELECT id FROM _booking_dups);

-- Step 4: defensive sweep for any pre-existing orphan cleanings whose
-- bookingId references a row that no longer exists. Should be a no-op after
-- the steps above, but cheap insurance.
DELETE FROM "Cleaning"
WHERE "bookingId" IS NOT NULL
  AND "bookingId" NOT IN (SELECT id FROM "Booking");

DROP TABLE _booking_dups;

-- Step 5: composite unique constraint that the application layer will rely on
-- for idempotent upserts (feeds rotate externalUid, so the previous single
-- @unique on externalUid was insufficient).
ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_apartmentId_source_checkIn_checkOut_key"
  UNIQUE ("apartmentId", "source", "checkIn", "checkOut");

-- Step 6: supporting indexes for range queries on check-in / check-out.
CREATE INDEX "Booking_checkIn_idx"  ON "Booking"("checkIn");
CREATE INDEX "Booking_checkOut_idx" ON "Booking"("checkOut");
