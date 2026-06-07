-- CreateIndex (unique idempotency: 1 delivery per apt per scheduledFor)
CREATE UNIQUE INDEX "Delivery_scheduledFor_apartmentId_key" ON "Delivery"("scheduledFor", "apartmentId");

-- CreateIndex
CREATE INDEX "Delivery_scheduledFor_status_idx" ON "Delivery"("scheduledFor", "status");
