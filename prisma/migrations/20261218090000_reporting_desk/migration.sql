BEGIN;
-- Additive: existing reporting routines keep their dates, cadence, notification settings and status.
ALTER TABLE "ReportReminder"
  ADD COLUMN "reportPlatform" TEXT NOT NULL DEFAULT 'META',
  ADD COLUMN "reportType" TEXT NOT NULL DEFAULT 'WEEKLY';
UPDATE "ReportReminder" SET "reportType" = 'MONTHLY' WHERE cadence IN ('MONTHLY','MONTHLY_FIXED');

CREATE TABLE "ReportReminderCompletion" (
  "id" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "reportId" TEXT,
  "evidenceKey" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "sentAt" TIMESTAMP(3) NOT NULL,
  "dueAt" TIMESTAMP(3) NOT NULL,
  "cycleToken" TEXT NOT NULL,
  "completedCycleToken" TEXT NOT NULL,
  "previousJson" TEXT NOT NULL,
  "undoneAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReportReminderCompletion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReportReminderCompletion_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "ReportReminder"("clientId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ReportReminderCompletion_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ReportReminderCompletion_source_check" CHECK ("source" IN ('MANUAL','EMAIL'))
);
CREATE UNIQUE INDEX "ReportReminderCompletion_evidenceKey_key" ON "ReportReminderCompletion"("evidenceKey");
CREATE INDEX "ReportReminderCompletion_clientId_createdAt_idx" ON "ReportReminderCompletion"("clientId","createdAt");

COMMIT;
