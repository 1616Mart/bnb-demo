-- In-person check-in: default flag + free-text notes on Apartment,
-- per-booking override (null = inherit apartment default).
ALTER TABLE "Apartment" ADD COLUMN "requiresInPersonCheckIn" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Apartment" ADD COLUMN "inPersonCheckInNotes" TEXT;

ALTER TABLE "Booking" ADD COLUMN "inPersonCheckInOverride" BOOLEAN;
