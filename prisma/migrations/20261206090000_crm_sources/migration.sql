CREATE TABLE "CrmSource" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "clientId" TEXT NOT NULL REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "provider" TEXT NOT NULL CHECK ("provider" IN ('hubspot','zoho','ghl')),
 "credentials" TEXT NOT NULL,
 "catalogJson" TEXT NOT NULL,
 "configJson" TEXT,
 "version" INTEGER NOT NULL DEFAULT 1,
 "autoSync" BOOLEAN NOT NULL DEFAULT false,
 "snapshotJson" TEXT,
 "lastSyncedAt" TIMESTAMP(3),
 "lastAttemptAt" TIMESTAMP(3),
 "lastError" TEXT,
 "leaseToken" TEXT,
 "leaseUntil" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "CrmSource_clientId_key" ON "CrmSource"("clientId");
CREATE INDEX "CrmSource_auto_scan_idx" ON "CrmSource"("autoSync","lastAttemptAt");
