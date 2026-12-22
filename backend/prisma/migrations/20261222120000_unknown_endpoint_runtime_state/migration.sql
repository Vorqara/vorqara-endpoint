ALTER TABLE "EndpointHealth"
ALTER COLUMN "networkConnected" DROP NOT NULL,
ALTER COLUMN "pendingRestart" DROP NOT NULL;
