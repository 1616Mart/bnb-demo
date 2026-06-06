-- CreateEnum
CREATE TYPE "GeocodeStatus" AS ENUM ('PENDING', 'OK', 'FAILED', 'MANUAL', 'NEEDS_REVIEW');

-- AlterTable
ALTER TABLE "Apartment" ADD COLUMN     "geocodeStatus" "GeocodeStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION;
