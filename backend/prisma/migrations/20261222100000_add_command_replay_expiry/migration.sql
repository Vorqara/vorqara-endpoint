ALTER TABLE "EndpointCommand"
ADD COLUMN "operationId" TEXT,
ADD COLUMN "expiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "EndpointCommand_endpointId_operationId_key"
ON "EndpointCommand"("endpointId", "operationId");
