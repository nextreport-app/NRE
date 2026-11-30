CREATE TABLE "SharedMetaProfile" (
 "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "externalId" TEXT NOT NULL,
 "credentials" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "SharedMetaProfile_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "SharedMetaProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SharedMetaProfile_userId_externalId_key" ON "SharedMetaProfile"("userId","externalId");
CREATE INDEX "SharedMetaProfile_userId_idx" ON "SharedMetaProfile"("userId");
ALTER TABLE "ClientProviderConnection" ADD COLUMN "sharedMetaProfileId" TEXT;
ALTER TABLE "ClientProviderConnection" ADD CONSTRAINT "ClientProviderConnection_sharedMetaProfileId_fkey" FOREIGN KEY ("sharedMetaProfileId") REFERENCES "SharedMetaProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- Existing account defaults and client-specific grants remain unchanged.
-- Owners may explicitly reconnect or choose a saved profile to move a client.
CREATE INDEX "ClientProviderConnection_sharedMetaProfileId_idx" ON "ClientProviderConnection"("sharedMetaProfileId");
