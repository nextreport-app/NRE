CREATE TABLE "PerformanceExperiment" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "clientId" TEXT REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "propertyId" TEXT REFERENCES "SocialProperty"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "provider" TEXT NOT NULL,
 "sourceKey" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'planned' CHECK ("status" IN ('planned','running','completed','stopped')),
 "version" INTEGER NOT NULL DEFAULT 1,
 "planJson" TEXT NOT NULL,
 "outcomeJson" TEXT,
 "notes" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CHECK (("provider" = 'social' AND "propertyId" IS NOT NULL AND "clientId" IS NULL) OR ("provider" IN ('meta','ga4','gsc') AND "clientId" IS NOT NULL AND "propertyId" IS NULL))
);
CREATE INDEX "PerformanceExperiment_client_source_idx" ON "PerformanceExperiment"("userId","clientId","provider","sourceKey","createdAt");
CREATE INDEX "PerformanceExperiment_social_source_idx" ON "PerformanceExperiment"("userId","propertyId","sourceKey","createdAt");
