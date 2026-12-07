-- Client accounts: anyone can create a client account with a lender, give their
-- details before applying, and applications belong to the login that made them.
-- Additive only; the previous release runs unchanged against it.
--
-- PhoneOtp.tenantId becomes nullable so staff can request a sign-in code from the
-- plain sign-in page, which names no lender.

-- DropForeignKey
ALTER TABLE "PhoneOtp" DROP CONSTRAINT "PhoneOtp_tenantId_fkey";

-- AlterTable
ALTER TABLE "LoanApplication" ADD COLUMN     "userId" TEXT;

-- AlterTable
ALTER TABLE "PhoneOtp" ALTER COLUMN "tenantId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "ClientProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "idNumber" TEXT NOT NULL,
    "dateOfBirth" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "phoneKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientProfile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClientProfile_userId_key" ON "ClientProfile"("userId");

-- CreateIndex
CREATE INDEX "ClientProfile_tenantId_phoneKey_idx" ON "ClientProfile"("tenantId", "phoneKey");

-- CreateIndex
CREATE UNIQUE INDEX "ClientProfile_tenantId_idNumber_key" ON "ClientProfile"("tenantId", "idNumber");

-- CreateIndex
CREATE INDEX "LoanApplication_userId_idx" ON "LoanApplication"("userId");

-- AddForeignKey
ALTER TABLE "LoanApplication" ADD CONSTRAINT "LoanApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PhoneOtp" ADD CONSTRAINT "PhoneOtp_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientProfile" ADD CONSTRAINT "ClientProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientProfile" ADD CONSTRAINT "ClientProfile_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
