CREATE TYPE "SecurityAuditOutcome" AS ENUM ('SUCCESS', 'FAILURE');

CREATE TABLE "SecurityAuditEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "actorId" TEXT,
    "actorType" TEXT,
    "eventType" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT,
    "outcome" "SecurityAuditOutcome" NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SecurityAuditEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SecurityAuditEvent_organizationId_createdAt_idx"
    ON "SecurityAuditEvent"("organizationId", "createdAt");
CREATE INDEX "SecurityAuditEvent_actorId_createdAt_idx"
    ON "SecurityAuditEvent"("actorId", "createdAt");
CREATE INDEX "SecurityAuditEvent_eventType_createdAt_idx"
    ON "SecurityAuditEvent"("eventType", "createdAt");
