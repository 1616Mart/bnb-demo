-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('SCHEDULED', 'DELIVERED', 'SKIPPED', 'PROBLEM');

-- CreateTable
CREATE TABLE "Warehouse" (
    "id" TEXT NOT NULL,
    "airtableId" TEXT,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "pin" TEXT,
    "telegramChatId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WarehouseStock" (
    "id" TEXT NOT NULL,
    "airtableId" TEXT,
    "linenType" "LinenType" NOT NULL,
    "total" INTEGER NOT NULL DEFAULT 0,
    "minThreshold" INTEGER NOT NULL DEFAULT 0,
    "lastAlertSent" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WarehouseStock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Delivery" (
    "id" TEXT NOT NULL,
    "apartmentId" TEXT NOT NULL,
    "cleaningId" TEXT,
    "warehouseId" TEXT,
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'SCHEDULED',
    "deliveredAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Delivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_airtableId_key" ON "Warehouse"("airtableId");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_pin_key" ON "Warehouse"("pin");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_telegramChatId_key" ON "Warehouse"("telegramChatId");

-- CreateIndex
CREATE UNIQUE INDEX "WarehouseStock_airtableId_key" ON "WarehouseStock"("airtableId");

-- CreateIndex
CREATE UNIQUE INDEX "WarehouseStock_linenType_key" ON "WarehouseStock"("linenType");

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_cleaningId_key" ON "Delivery"("cleaningId");

-- CreateIndex
CREATE INDEX "Delivery_scheduledFor_idx" ON "Delivery"("scheduledFor");

-- CreateIndex
CREATE INDEX "Delivery_apartmentId_idx" ON "Delivery"("apartmentId");

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_apartmentId_fkey" FOREIGN KEY ("apartmentId") REFERENCES "Apartment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_cleaningId_fkey" FOREIGN KEY ("cleaningId") REFERENCES "Cleaning"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

