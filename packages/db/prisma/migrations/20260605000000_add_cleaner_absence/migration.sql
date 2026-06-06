-- CreateTable
CREATE TABLE "CleanerAbsence" (
    "id" TEXT NOT NULL,
    "cleanerId" TEXT NOT NULL,
    "dateFrom" TIMESTAMP(3) NOT NULL,
    "dateTo" TIMESTAMP(3) NOT NULL,
    "reason" TEXT,
    "createdByManagerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CleanerAbsence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CleanerAbsence_cleanerId_dateFrom_dateTo_idx" ON "CleanerAbsence"("cleanerId", "dateFrom", "dateTo");

-- CreateIndex
CREATE INDEX "CleanerAbsence_dateFrom_dateTo_idx" ON "CleanerAbsence"("dateFrom", "dateTo");

-- AddForeignKey
ALTER TABLE "CleanerAbsence" ADD CONSTRAINT "CleanerAbsence_cleanerId_fkey" FOREIGN KEY ("cleanerId") REFERENCES "Cleaner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleanerAbsence" ADD CONSTRAINT "CleanerAbsence_createdByManagerId_fkey" FOREIGN KEY ("createdByManagerId") REFERENCES "Manager"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

