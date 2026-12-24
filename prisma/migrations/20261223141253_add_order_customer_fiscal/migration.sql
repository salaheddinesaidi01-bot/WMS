-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "customerAi" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "customerNif" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "customerNis" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "customerRc" TEXT NOT NULL DEFAULT '';
