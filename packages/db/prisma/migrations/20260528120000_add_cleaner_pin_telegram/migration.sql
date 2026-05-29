-- AlterTable
ALTER TABLE "Cleaner" ADD COLUMN     "pin" TEXT,
ADD COLUMN     "telegramChatId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Cleaner_pin_key" ON "Cleaner"("pin");

-- CreateIndex
CREATE UNIQUE INDEX "Cleaner_telegramChatId_key" ON "Cleaner"("telegramChatId");
