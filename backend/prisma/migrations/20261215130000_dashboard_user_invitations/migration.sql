CREATE TYPE "public"."InvitationStatus" AS ENUM (
    'PENDING',
    'ACCEPTED',
    'EXPIRED',
    'REVOKED'
);

CREATE TABLE "public"."DashboardInvitation" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "activeKey" TEXT,
    "organizationId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "issuedById" TEXT NOT NULL,
    "acceptedByUserId" TEXT,
    "status" "public"."InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DashboardInvitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DashboardInvitation_tokenHash_key"
    ON "public"."DashboardInvitation"("tokenHash");
CREATE UNIQUE INDEX "DashboardInvitation_activeKey_key"
    ON "public"."DashboardInvitation"("activeKey");
CREATE INDEX "DashboardInvitation_organizationId_email_status_expiresAt_idx"
    ON "public"."DashboardInvitation"("organizationId", "email", "status", "expiresAt");
CREATE INDEX "DashboardInvitation_issuedById_createdAt_idx"
    ON "public"."DashboardInvitation"("issuedById", "createdAt");
CREATE INDEX "DashboardInvitation_expiresAt_status_idx"
    ON "public"."DashboardInvitation"("expiresAt", "status");

ALTER TABLE "public"."DashboardInvitation"
    ADD CONSTRAINT "DashboardInvitation_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."DashboardInvitation"
    ADD CONSTRAINT "DashboardInvitation_roleId_fkey"
    FOREIGN KEY ("roleId") REFERENCES "public"."Role"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "public"."DashboardInvitation"
    ADD CONSTRAINT "DashboardInvitation_issuedById_fkey"
    FOREIGN KEY ("issuedById") REFERENCES "public"."User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "public"."DashboardInvitation"
    ADD CONSTRAINT "DashboardInvitation_acceptedByUserId_fkey"
    FOREIGN KEY ("acceptedByUserId") REFERENCES "public"."User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
