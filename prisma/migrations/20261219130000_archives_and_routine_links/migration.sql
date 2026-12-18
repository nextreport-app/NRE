-- AlterTable
ALTER TABLE "EmailDelivery" ADD COLUMN "archiveId" TEXT, ADD COLUMN "archivePreparedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ReportArchive" (
    "id" TEXT NOT NULL,
    "versionKey" TEXT NOT NULL,
    "publicToken" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "reportId" TEXT,
    "originalReportId" TEXT NOT NULL,
    "reportDigest" TEXT NOT NULL,
    "sourceFilePath" TEXT NOT NULL,
    "filePath" TEXT,
    "fileSha256" TEXT,
    "fileName" TEXT NOT NULL,
    "summaryJson" TEXT,
    "displayName" TEXT,
    "reportPlatform" TEXT NOT NULL,
    "reportType" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "periodLabel" TEXT NOT NULL,
    "retentionDays" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "availableAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "sendCount" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "protectedUntil" TIMESTAMP(3) NOT NULL,
    "leaseUntil" TIMESTAMP(3),
    "leaseToken" TEXT,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "ReportArchive_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportRoutineAutomation" (
    "routineKey" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "routineId" TEXT,
    "primaryClientId" TEXT,
    "scheduleId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportRoutineAutomation_pkey" PRIMARY KEY ("routineKey")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReportArchive_versionKey_key" ON "ReportArchive"("versionKey");

-- CreateIndex
CREATE UNIQUE INDEX "ReportArchive_publicToken_key" ON "ReportArchive"("publicToken");

-- CreateIndex
CREATE INDEX "ReportArchive_clientId_availableAt_idx" ON "ReportArchive"("clientId", "availableAt");

-- CreateIndex
CREATE INDEX "ReportArchive_expiresAt_protectedUntil_idx" ON "ReportArchive"("expiresAt", "protectedUntil");

-- CreateIndex
CREATE UNIQUE INDEX "ReportRoutineAutomation_routineId_key" ON "ReportRoutineAutomation"("routineId");

-- CreateIndex
CREATE UNIQUE INDEX "ReportRoutineAutomation_primaryClientId_key" ON "ReportRoutineAutomation"("primaryClientId");

-- CreateIndex
CREATE UNIQUE INDEX "ReportRoutineAutomation_scheduleId_key" ON "ReportRoutineAutomation"("scheduleId");

-- CreateIndex
CREATE UNIQUE INDEX "ReportRoutineAutomation_routineId_clientId_key" ON "ReportRoutineAutomation"("routineId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ReportRoutineAutomation_scheduleId_clientId_key" ON "ReportRoutineAutomation"("scheduleId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSchedule_id_clientId_key" ON "ReportSchedule"("id", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ReportingRoutine_id_clientId_key" ON "ReportingRoutine"("id", "clientId");

-- AddForeignKey
ALTER TABLE "EmailDelivery" ADD CONSTRAINT "EmailDelivery_archiveId_fkey" FOREIGN KEY ("archiveId") REFERENCES "ReportArchive"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportArchive" ADD CONSTRAINT "ReportArchive_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportArchive" ADD CONSTRAINT "ReportArchive_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportRoutineAutomation" ADD CONSTRAINT "ReportRoutineAutomation_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportRoutineAutomation" ADD CONSTRAINT "ReportRoutineAutomation_routineId_clientId_fkey" FOREIGN KEY ("routineId", "clientId") REFERENCES "ReportingRoutine"("id", "clientId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportRoutineAutomation" ADD CONSTRAINT "ReportRoutineAutomation_primaryClientId_fkey" FOREIGN KEY ("primaryClientId") REFERENCES "ReportReminder"("clientId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportRoutineAutomation" ADD CONSTRAINT "ReportRoutineAutomation_scheduleId_clientId_fkey" FOREIGN KEY ("scheduleId", "clientId") REFERENCES "ReportSchedule"("id", "clientId") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "ReportRoutineAutomation" ADD CONSTRAINT "ReportRoutineAutomation_target_check" CHECK (
  ("routineId" IS NOT NULL AND "primaryClientId" IS NULL AND "routineKey" = 'routine:' || "routineId") OR
  ("routineId" IS NULL AND "primaryClientId" IS NOT NULL AND "primaryClientId" = "clientId" AND "routineKey" = 'main:' || "clientId")
);
ALTER TABLE "ReportArchive" ADD CONSTRAINT "ReportArchive_retention_check" CHECK ("retentionDays" IN (7,14,30,60,90) AND "sendCount" >= 0);

-- Preserve the content contract even if a future application path accidentally attempts a rewrite.
CREATE FUNCTION preserve_report_archive_content() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(NEW."versionKey",NEW."publicToken",NEW."clientId",NEW."originalReportId",NEW."reportDigest",NEW."sourceFilePath",NEW."fileName",NEW."summaryJson",NEW."displayName",NEW."reportPlatform",NEW."reportType",NEW."clientName",NEW."currency",NEW."timezone",NEW."periodLabel",NEW."retentionDays")
 IS DISTINCT FROM ROW(OLD."versionKey",OLD."publicToken",OLD."clientId",OLD."originalReportId",OLD."reportDigest",OLD."sourceFilePath",OLD."fileName",OLD."summaryJson",OLD."displayName",OLD."reportPlatform",OLD."reportType",OLD."clientName",OLD."currency",OLD."timezone",OLD."periodLabel",OLD."retentionDays")
 OR (OLD."filePath" IS NOT NULL AND ROW(NEW."filePath",NEW."fileSha256") IS DISTINCT FROM ROW(OLD."filePath",OLD."fileSha256")) THEN
  RAISE EXCEPTION 'Preserved report content is immutable';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER "ReportArchive_immutable_content" BEFORE UPDATE ON "ReportArchive" FOR EACH ROW EXECUTE FUNCTION preserve_report_archive_content();

ALTER TABLE "ReportArchive" ADD CONSTRAINT "ReportArchive_file_pair_check" CHECK (("filePath" IS NULL AND "fileSha256" IS NULL) OR ("filePath" IS NOT NULL AND "fileSha256" IS NOT NULL AND "fileSha256" ~ '^[a-f0-9]{64}$'));
ALTER TABLE "ReportArchive" ADD CONSTRAINT "ReportArchive_available_file_check" CHECK ("availableAt" IS NULL OR "filePath" IS NOT NULL);
