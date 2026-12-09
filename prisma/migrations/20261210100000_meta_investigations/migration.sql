CREATE TABLE "PerformanceInvestigation" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "sourceKey" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'observing',
  "version" INTEGER NOT NULL DEFAULT 1,
  "baselineJson" TEXT NOT NULL,
  "reviewJson" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PerformanceInvestigation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PerformanceInvestigation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "PerformanceInvestigation_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PerformanceInvestigation_owner_source_idx" ON "PerformanceInvestigation"("userId", "clientId", "sourceKey", "createdAt");
