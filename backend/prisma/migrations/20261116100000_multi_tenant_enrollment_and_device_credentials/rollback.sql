-- Rollback for 20261116100000_multi_tenant_enrollment_and_device_credentials

-- Revert foreign key to SET NULL
ALTER TABLE "public"."Endpoint" DROP CONSTRAINT IF EXISTS "Endpoint_organizationId_fkey";
ALTER TABLE "public"."Endpoint" ADD CONSTRAINT "Endpoint_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Revert organizationId column to nullable
ALTER TABLE "public"."Endpoint" ALTER COLUMN "organizationId" DROP NOT NULL;

-- Drop tenant-scoped indexes
DROP INDEX IF EXISTS "public"."Endpoint_organizationId_hostname_idx";
DROP INDEX IF EXISTS "public"."Endpoint_organizationId_status_idx";
DROP INDEX IF EXISTS "public"."Endpoint_macAddress_idx";
DROP INDEX IF EXISTS "public"."Endpoint_serialNumber_idx";

-- Restore unique indexes
CREATE UNIQUE INDEX "Endpoint_serialNumber_key" ON "public"."Endpoint"("serialNumber");
CREATE UNIQUE INDEX "Endpoint_macAddress_key" ON "public"."Endpoint"("macAddress");

-- Drop device credentials columns
ALTER TABLE "public"."Endpoint" DROP COLUMN IF EXISTS "credentialRevokedAt";
ALTER TABLE "public"."Endpoint" DROP COLUMN IF EXISTS "credentialIssuedAt";
ALTER TABLE "public"."Endpoint" DROP COLUMN IF EXISTS "deviceSecretHash";

-- Drop EnrollmentToken table
DROP TABLE IF EXISTS "public"."EnrollmentToken" CASCADE;
