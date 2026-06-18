-- Manager-ranked priority for apartments (1 = top). Unique so swap/reorder
-- happens via 2-phase update (nullify then set) inside a transaction.
ALTER TABLE "Apartment" ADD COLUMN "priority" INTEGER;

CREATE UNIQUE INDEX "Apartment_priority_key" ON "Apartment"("priority");
