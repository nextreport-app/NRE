CREATE TABLE "TemplateConversionRequest" (
 "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "clientId" TEXT,
 "name" TEXT NOT NULL, "originalFileName" TEXT NOT NULL, "sourcePath" TEXT NOT NULL,
 "requirements" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
 "customerMessage" TEXT NOT NULL DEFAULT '', "reviewNotes" TEXT NOT NULL DEFAULT '',
 "estimatedReadyAt" TIMESTAMP(3), "mappedTemplateId" TEXT, "approvedBy" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "TemplateConversionRequest_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "TemplateConversionRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "TemplateConversionRequest_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 CONSTRAINT "TemplateConversionRequest_mappedTemplateId_fkey" FOREIGN KEY ("mappedTemplateId") REFERENCES "AgencyTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "TemplateConversionRequest_mappedTemplateId_key" ON "TemplateConversionRequest"("mappedTemplateId");
CREATE INDEX "TemplateConversionRequest_userId_createdAt_idx" ON "TemplateConversionRequest"("userId", "createdAt");
CREATE INDEX "TemplateConversionRequest_status_updatedAt_idx" ON "TemplateConversionRequest"("status", "updatedAt");
