-- Tenant websites: a landing-page template, lender-editable copy and an optional
-- domain of the lender's own. Additive only, so the previous release keeps
-- working against this schema (see deploy/README.md, "Rollback").
ALTER TABLE "Tenant" ADD COLUMN "customDomain" TEXT;
ALTER TABLE "Tenant" ADD COLUMN "siteTemplate" TEXT NOT NULL DEFAULT 'trust';
ALTER TABLE "Tenant" ADD COLUMN "siteContent" JSONB NOT NULL DEFAULT '{}';

CREATE UNIQUE INDEX "Tenant_customDomain_key" ON "Tenant"("customDomain");

-- Raccoons keeps its bespoke site and its own domain. Without this row the
-- public site at raccoonsfinance.com would stop resolving to a tenant the
-- moment hosts start deciding which lender is shown.
UPDATE "Tenant"
SET "siteTemplate" = 'rfs', "customDomain" = 'raccoonsfinance.com'
WHERE "slug" = 'rfs';

-- Borrower sign-in codes can now go to an email address as well as a phone.
ALTER TABLE "PhoneOtp" ALTER COLUMN "phone" DROP NOT NULL;
ALTER TABLE "PhoneOtp" ADD COLUMN "email" TEXT;

CREATE INDEX "PhoneOtp_tenantId_email_createdAt_idx" ON "PhoneOtp"("tenantId", "email", "createdAt");
