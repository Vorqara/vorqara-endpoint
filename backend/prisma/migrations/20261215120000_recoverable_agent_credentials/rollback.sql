DROP TABLE IF EXISTS "EnrollmentRecovery";
DROP TABLE IF EXISTS "AgentCredentialRecovery";
ALTER TABLE "Endpoint" DROP COLUMN IF EXISTS "connectivityStatus";
UPDATE "EndpointCommand" SET "status" = 'FAILED' WHERE "status" = 'UNSUPPORTED';
ALTER TABLE "EndpointCommand" ALTER COLUMN "status" DROP DEFAULT;
ALTER TYPE "CommandStatus" RENAME TO "CommandStatus_with_unsupported";
CREATE TYPE "CommandStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');
ALTER TABLE "EndpointCommand"
  ALTER COLUMN "status" TYPE "CommandStatus"
  USING ("status"::text::"CommandStatus");
ALTER TABLE "EndpointCommand" ALTER COLUMN "status" SET DEFAULT 'PENDING';
DROP TYPE "CommandStatus_with_unsupported";
DROP TYPE IF EXISTS "ConnectivityStatus";
