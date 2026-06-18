-- Add Telegram chat link + login PIN for the Host bot.
ALTER TABLE "Host" ADD COLUMN "pin" TEXT;
ALTER TABLE "Host" ADD COLUMN "telegramChatId" TEXT;

CREATE UNIQUE INDEX "Host_pin_key" ON "Host"("pin");
CREATE UNIQUE INDEX "Host_telegramChatId_key" ON "Host"("telegramChatId");
