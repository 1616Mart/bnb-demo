-- CreateEnum
CREATE TYPE "IcalSource" AS ENUM ('BOOKING', 'GUESTY', 'AIRBNB', 'KROSSBOOKING', 'LODGIFY', 'ALTRO');

-- DropIndex
DROP INDEX "Apartment_zone_idx";

-- AlterTable
ALTER TABLE "Apartment" DROP COLUMN "zone",
ADD COLUMN     "airtableId" TEXT,
ADD COLUMN     "bnbCode" TEXT,
ADD COLUMN     "zoneId" TEXT;

-- AlterTable
ALTER TABLE "Cleaner" ADD COLUMN     "airtableId" TEXT,
ADD COLUMN     "cleanerGroup" TEXT,
ALTER COLUMN "phone" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Host" ADD COLUMN     "airtableId" TEXT;

-- AlterTable
ALTER TABLE "IcalUrl" DROP COLUMN "source",
ADD COLUMN     "source" "IcalSource" NOT NULL;

-- CreateTable
CREATE TABLE "Zone" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Zone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CleanerZone" (
    "id" TEXT NOT NULL,
    "cleanerId" TEXT NOT NULL,
    "zoneId" TEXT NOT NULL,

    CONSTRAINT "CleanerZone_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Zone_name_key" ON "Zone"("name");

-- CreateIndex
CREATE UNIQUE INDEX "CleanerZone_cleanerId_zoneId_key" ON "CleanerZone"("cleanerId", "zoneId");

-- CreateIndex
CREATE UNIQUE INDEX "Apartment_airtableId_key" ON "Apartment"("airtableId");

-- CreateIndex
CREATE INDEX "Apartment_zoneId_idx" ON "Apartment"("zoneId");

-- CreateIndex
CREATE UNIQUE INDEX "Cleaner_airtableId_key" ON "Cleaner"("airtableId");

-- CreateIndex
CREATE UNIQUE INDEX "Host_airtableId_key" ON "Host"("airtableId");

-- CreateIndex
CREATE UNIQUE INDEX "IcalUrl_apartmentId_source_key" ON "IcalUrl"("apartmentId", "source");

-- AddForeignKey
ALTER TABLE "Apartment" ADD CONSTRAINT "Apartment_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "Zone"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleanerZone" ADD CONSTRAINT "CleanerZone_cleanerId_fkey" FOREIGN KEY ("cleanerId") REFERENCES "Cleaner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleanerZone" ADD CONSTRAINT "CleanerZone_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "Zone"("id") ON DELETE CASCADE ON UPDATE CASCADE;
