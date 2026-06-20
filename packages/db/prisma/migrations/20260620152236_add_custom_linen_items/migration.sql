-- CreateTable
CREATE TABLE "CustomLinenItem" (
    "id" TEXT NOT NULL,
    "apartmentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomLinenItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CustomLinenItem_apartmentId_name_key" ON "CustomLinenItem"("apartmentId", "name");

-- AddForeignKey
ALTER TABLE "CustomLinenItem" ADD CONSTRAINT "CustomLinenItem_apartmentId_fkey" FOREIGN KEY ("apartmentId") REFERENCES "Apartment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
