-- Courier model + Delivery.courierId (optional FK with SET NULL on delete).

CREATE TABLE "Courier" (
  "id"             TEXT NOT NULL,
  "name"           TEXT NOT NULL,
  "phone"          TEXT,
  "pin"            TEXT,
  "telegramChatId" TEXT,
  "active"         BOOLEAN NOT NULL DEFAULT true,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Courier_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Courier_pin_key" ON "Courier"("pin");
CREATE UNIQUE INDEX "Courier_telegramChatId_key" ON "Courier"("telegramChatId");

ALTER TABLE "Delivery" ADD COLUMN "courierId" TEXT;

ALTER TABLE "Delivery"
  ADD CONSTRAINT "Delivery_courierId_fkey"
  FOREIGN KEY ("courierId") REFERENCES "Courier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Delivery_courierId_scheduledFor_idx" ON "Delivery"("courierId", "scheduledFor");
