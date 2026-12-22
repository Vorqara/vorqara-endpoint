ALTER TABLE "EndpointHealth"
ALTER COLUMN "networkConnected" DROP NOT NULL,
ALTER COLUMN "networkConnected" DROP DEFAULT,
ALTER COLUMN "pendingRestart" DROP NOT NULL,
ALTER COLUMN "pendingRestart" DROP DEFAULT;
