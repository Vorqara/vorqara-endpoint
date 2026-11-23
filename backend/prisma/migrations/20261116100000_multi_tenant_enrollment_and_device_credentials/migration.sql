-- Stage 1: Create EnrollmentToken table
CREATE TABLE "public"."EnrollmentToken" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "maxUses" INTEGER NOT NULL DEFAULT 1,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EnrollmentToken_pkey" PRIMARY KEY ("id")
);

-- Unique and standard indexes for EnrollmentToken
CREATE UNIQUE INDEX "EnrollmentToken_tokenHash_key" ON "public"."EnrollmentToken"("tokenHash");
CREATE INDEX "EnrollmentToken_organizationId_idx" ON "public"."EnrollmentToken"("organizationId");
CREATE INDEX "EnrollmentToken_tokenHash_idx" ON "public"."EnrollmentToken"("tokenHash");
CREATE INDEX "EnrollmentToken_isActive_expiresAt_idx" ON "public"."EnrollmentToken"("isActive", "expiresAt");

-- Add foreign key constraint for EnrollmentToken
ALTER TABLE "public"."EnrollmentToken" ADD CONSTRAINT "EnrollmentToken_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Stage 2: Add Device Credentials & Relax Indexes on Endpoint
ALTER TABLE "public"."Endpoint" ADD COLUMN "deviceSecretHash" TEXT;
ALTER TABLE "public"."Endpoint" ADD COLUMN "credentialIssuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "public"."Endpoint" ADD COLUMN "credentialRevokedAt" TIMESTAMP(3);

-- Drop old global unique indexes if they exist
DROP INDEX IF EXISTS "public"."Endpoint_serialNumber_key";
DROP INDEX IF EXISTS "public"."Endpoint_macAddress_key";

-- Create safe tenant-scoped indexes
CREATE INDEX "Endpoint_serialNumber_idx" ON "public"."Endpoint"("serialNumber");
CREATE INDEX "Endpoint_macAddress_idx" ON "public"."Endpoint"("macAddress");
CREATE INDEX "Endpoint_organizationId_status_idx" ON "public"."Endpoint"("organizationId", "status");
CREATE INDEX "Endpoint_organizationId_hostname_idx" ON "public"."Endpoint"("organizationId", "hostname");

-- Stage 3: Safe Backfill & Constraint Hardening
-- Ensure default beta organization exists for any orphan endpoints
INSERT INTO "public"."Organization" ("id", "name", "slug", "subscriptionPlan", "status", "createdAt", "updatedAt")
VALUES ('00000000-0000-0000-0000-000000000001', 'Default Beta Organization', 'beta-default', 'FREE', 'ACTIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;

-- Backfill any existing endpoints with null organizationId
UPDATE "public"."Endpoint"
SET "organizationId" = '00000000-0000-0000-0000-000000000001'
WHERE "organizationId" IS NULL;

-- Harden organizationId column to NOT NULL
ALTER TABLE "public"."Endpoint" ALTER COLUMN "organizationId" SET NOT NULL;

-- Update foreign key constraint to RESTRICT
ALTER TABLE "public"."Endpoint" DROP CONSTRAINT IF EXISTS "Endpoint_organizationId_fkey";
ALTER TABLE "public"."Endpoint" ADD CONSTRAINT "Endpoint_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
