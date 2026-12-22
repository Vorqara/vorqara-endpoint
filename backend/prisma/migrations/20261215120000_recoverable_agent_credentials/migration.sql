CREATE TYPE "ConnectivityStatus" AS ENUM ('ONLINE', 'OFFLINE');
ALTER TYPE "CommandStatus" ADD VALUE 'UNSUPPORTED';

ALTER TABLE "Endpoint"
ADD COLUMN "connectivityStatus" "ConnectivityStatus" NOT NULL DEFAULT 'OFFLINE';

UPDATE "Endpoint"
SET "connectivityStatus" = CASE
  WHEN "status" = 'ONLINE' THEN 'ONLINE'::"ConnectivityStatus"
  ELSE 'OFFLINE'::"ConnectivityStatus"
END;

CREATE TABLE "AgentCredentialRecovery" (
    "id" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "endpointId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "previousSecretHash" TEXT,
    "previousIssuedAt" TIMESTAMP(3),
    "rotatedIssuedAt" TIMESTAMP(3) NOT NULL,
    "replacementCiphertext" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AgentCredentialRecovery_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AgentCredentialRecovery_operationId_key"
  ON "AgentCredentialRecovery"("operationId");
CREATE INDEX "AgentCredentialRecovery_endpointId_expiresAt_idx"
  ON "AgentCredentialRecovery"("endpointId", "expiresAt");
CREATE INDEX "AgentCredentialRecovery_expiresAt_idx"
  ON "AgentCredentialRecovery"("expiresAt");

CREATE TABLE "EnrollmentRecovery" (
    "id" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "enrollmentTokenId" TEXT NOT NULL,
    "endpointId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "deviceSecretCiphertext" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EnrollmentRecovery_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EnrollmentRecovery_operationId_key"
  ON "EnrollmentRecovery"("operationId");
CREATE INDEX "EnrollmentRecovery_enrollmentTokenId_expiresAt_idx"
  ON "EnrollmentRecovery"("enrollmentTokenId", "expiresAt");
CREATE INDEX "EnrollmentRecovery_expiresAt_idx"
  ON "EnrollmentRecovery"("expiresAt");
