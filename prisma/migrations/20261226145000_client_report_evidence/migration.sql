CREATE TABLE "ClientReportEvidence" (
  "id" TEXT PRIMARY KEY,
  "clientId" TEXT NOT NULL REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "propertyId" TEXT REFERENCES "SocialProperty"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" TEXT NOT NULL,
  "binding" TEXT NOT NULL,
  "endIso" TEXT NOT NULL,
  "sectionJson" TEXT NOT NULL,
  "dueDate" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ClientReportEvidence_clientId_endIso_idx" ON "ClientReportEvidence" ("clientId","endIso");
CREATE INDEX "ClientReportEvidence_propertyId_idx" ON "ClientReportEvidence" ("propertyId");
