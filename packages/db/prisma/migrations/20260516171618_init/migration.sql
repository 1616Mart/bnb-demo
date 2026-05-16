-- CreateEnum
CREATE TYPE "LinenType" AS ENUM ('LENZUOLO_SINGOLO', 'LENZUOLO_MATRIMONIALE', 'LENZUOLO_FRANCESE', 'FEDERA', 'COPRIPIUMINO_SINGOLO', 'COPRIPIUMINO_MATRIMONIALE', 'ASCIUGAMANO_DOCCIA', 'ASCIUGAMANO_VISO', 'ASCIUGAMANO_BIDET', 'SCENDIBAGNO', 'TORCIONE_CUCINA');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CleaningStatus" AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'MISSED');

-- CreateTable
CREATE TABLE "Host" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Host_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Apartment" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "zone" TEXT,
    "maxGuests" INTEGER NOT NULL DEFAULT 2,
    "hostId" TEXT NOT NULL,
    "cleanerNotes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Apartment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IcalUrl" (
    "id" TEXT NOT NULL,
    "apartmentId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "lastSyncedAt" TIMESTAMP(3),
    "lastEtag" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "IcalUrl_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KitItem" (
    "id" TEXT NOT NULL,
    "apartmentId" TEXT NOT NULL,
    "linenType" "LinenType" NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "KitItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LinenStock" (
    "id" TEXT NOT NULL,
    "apartmentId" TEXT NOT NULL,
    "linenType" "LinenType" NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LinenStock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "apartmentId" TEXT NOT NULL,
    "externalUid" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "checkIn" TIMESTAMP(3) NOT NULL,
    "checkOut" TIMESTAMP(3) NOT NULL,
    "numGuests" INTEGER,
    "status" "BookingStatus" NOT NULL DEFAULT 'CONFIRMED',
    "rawSummary" TEXT,
    "rawDescription" TEXT,
    "lastModified" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cleaner" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Cleaner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cleaning" (
    "id" TEXT NOT NULL,
    "apartmentId" TEXT NOT NULL,
    "bookingId" TEXT,
    "cleanerId" TEXT,
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "status" "CleaningStatus" NOT NULL DEFAULT 'SCHEDULED',
    "photoBathroomUrl" TEXT,
    "photoKitchenUrl" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cleaning_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LinenMovement" (
    "id" TEXT NOT NULL,
    "cleaningId" TEXT NOT NULL,
    "linenType" "LinenType" NOT NULL,
    "qtyIn" INTEGER NOT NULL DEFAULT 0,
    "qtyOut" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LinenMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Apartment_hostId_idx" ON "Apartment"("hostId");

-- CreateIndex
CREATE INDEX "Apartment_zone_idx" ON "Apartment"("zone");

-- CreateIndex
CREATE INDEX "IcalUrl_apartmentId_idx" ON "IcalUrl"("apartmentId");

-- CreateIndex
CREATE UNIQUE INDEX "KitItem_apartmentId_linenType_key" ON "KitItem"("apartmentId", "linenType");

-- CreateIndex
CREATE UNIQUE INDEX "LinenStock_apartmentId_linenType_key" ON "LinenStock"("apartmentId", "linenType");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_externalUid_key" ON "Booking"("externalUid");

-- CreateIndex
CREATE INDEX "Booking_apartmentId_checkOut_idx" ON "Booking"("apartmentId", "checkOut");

-- CreateIndex
CREATE UNIQUE INDEX "Cleaner_phone_key" ON "Cleaner"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "Cleaning_bookingId_key" ON "Cleaning"("bookingId");

-- CreateIndex
CREATE INDEX "Cleaning_scheduledFor_idx" ON "Cleaning"("scheduledFor");

-- CreateIndex
CREATE INDEX "Cleaning_cleanerId_scheduledFor_idx" ON "Cleaning"("cleanerId", "scheduledFor");

-- AddForeignKey
ALTER TABLE "Apartment" ADD CONSTRAINT "Apartment_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "Host"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IcalUrl" ADD CONSTRAINT "IcalUrl_apartmentId_fkey" FOREIGN KEY ("apartmentId") REFERENCES "Apartment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitItem" ADD CONSTRAINT "KitItem_apartmentId_fkey" FOREIGN KEY ("apartmentId") REFERENCES "Apartment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinenStock" ADD CONSTRAINT "LinenStock_apartmentId_fkey" FOREIGN KEY ("apartmentId") REFERENCES "Apartment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_apartmentId_fkey" FOREIGN KEY ("apartmentId") REFERENCES "Apartment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cleaning" ADD CONSTRAINT "Cleaning_apartmentId_fkey" FOREIGN KEY ("apartmentId") REFERENCES "Apartment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cleaning" ADD CONSTRAINT "Cleaning_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cleaning" ADD CONSTRAINT "Cleaning_cleanerId_fkey" FOREIGN KEY ("cleanerId") REFERENCES "Cleaner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LinenMovement" ADD CONSTRAINT "LinenMovement_cleaningId_fkey" FOREIGN KEY ("cleaningId") REFERENCES "Cleaning"("id") ON DELETE CASCADE ON UPDATE CASCADE;
