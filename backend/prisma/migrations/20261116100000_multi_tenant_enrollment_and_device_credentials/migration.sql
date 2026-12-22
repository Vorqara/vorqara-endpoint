BEGIN;

-- Stage 0: Validate canonical organization ownership and endpoint tenant mapping
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "public"."Organization"
        WHERE "id" = '00000000-0000-0000-0000-000000000001'
          AND "slug" <> 'beta-default'
    ) THEN
        RAISE EXCEPTION
            'Migration 9 cannot proceed: the canonical beta organization ID already belongs to a different slug.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "public"."Organization"
        WHERE "slug" = 'beta-default'
          AND "id" <> '00000000-0000-0000-0000-000000000001'
    ) THEN
        RAISE EXCEPTION
            'Migration 9 cannot proceed: the beta-default slug already belongs to a different organization ID.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "public"."Endpoint"
        WHERE "organizationId" IS NULL
    ) THEN
        RAISE EXCEPTION
            'Migration 9 cannot proceed: endpoint rows with null organizationId require explicit tenant ownership mapping outside this migration.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM "public"."Organization"
        WHERE "id" = '00000000-0000-0000-0000-000000000001'
          AND "slug" = 'beta-default'
    ) THEN
        INSERT INTO "public"."Organization" ("id", "name", "slug", "subscriptionPlan", "status", "createdAt", "updatedAt")
        VALUES ('00000000-0000-0000-0000-000000000001', 'Default Beta Organization', 'beta-default', 'FREE', 'ACTIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
    END IF;
END $$;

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

-- Stage 3: Constraint hardening after tenant ownership validation
-- Harden organizationId column to NOT NULL
ALTER TABLE "public"."Endpoint" ALTER COLUMN "organizationId" SET NOT NULL;

-- Update foreign key constraint to RESTRICT
ALTER TABLE "public"."Endpoint" DROP CONSTRAINT IF EXISTS "Endpoint_organizationId_fkey";
ALTER TABLE "public"."Endpoint" ADD CONSTRAINT "Endpoint_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
