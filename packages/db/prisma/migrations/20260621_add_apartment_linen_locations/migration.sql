-- Physical locations of clean / dirty linen inside the apartment, shown to
-- couriers when delivering.
ALTER TABLE "Apartment" ADD COLUMN "cleanLinenLocation" TEXT;
ALTER TABLE "Apartment" ADD COLUMN "dirtyLinenLocation" TEXT;
