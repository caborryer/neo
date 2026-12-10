-- HU-38: Nutrición como adicional que la Coach activa por usuaria.
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "nutritionEnabled" BOOLEAN NOT NULL DEFAULT false;
