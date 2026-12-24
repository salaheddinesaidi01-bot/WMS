-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CodEntryType" ADD VALUE 'SALE';
ALTER TYPE "CodEntryType" ADD VALUE 'EXPENSE';
ALTER TYPE "CodEntryType" ADD VALUE 'CHARGE';

-- AlterTable
ALTER TABLE "CodLedgerEntry" ADD COLUMN     "account" TEXT NOT NULL DEFAULT 'Espèces',
ADD COLUMN     "category" TEXT NOT NULL DEFAULT 'Général',
ADD COLUMN     "cogs" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "entryDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "reference" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN     "ai" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "nif" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "nis" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "rc" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "vatRate" DECIMAL(5,2) NOT NULL DEFAULT 19;

-- CreateIndex
CREATE INDEX "CodLedgerEntry_workspaceId_entryDate_idx" ON "CodLedgerEntry"("workspaceId", "entryDate");
