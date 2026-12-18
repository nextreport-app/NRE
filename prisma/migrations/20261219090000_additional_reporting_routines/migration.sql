-- Additive: original ReportReminder and its completion history are untouched.
CREATE TABLE "ReportingRoutine" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "clientId" TEXT NOT NULL REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "name" TEXT NOT NULL,
 "reportPlatform" TEXT NOT NULL,
 "reportType" TEXT NOT NULL,
 "enabled" BOOLEAN NOT NULL DEFAULT true,
 "cadence" TEXT NOT NULL,
 "intervalDays" INTEGER NOT NULL DEFAULT 7,
 "monthDay" INTEGER NOT NULL DEFAULT 1,
 "time" TEXT NOT NULL DEFAULT '09:00',
 "timezone" TEXT NOT NULL,
 "leadDays" INTEGER NOT NULL DEFAULT 0,
 "nextDueAt" TIMESTAMP(3) NOT NULL,
 "cycleToken" TEXT NOT NULL,
 "configuredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "lastCompletedAt" TIMESTAMP(3),
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "ReportingRoutine_name_check" CHECK (length(trim("name")) BETWEEN 1 AND 80),
 CONSTRAINT "ReportingRoutine_timing_check" CHECK ("intervalDays" BETWEEN 1 AND 365 AND "monthDay" BETWEEN 1 AND 31 AND "leadDays" BETWEEN 0 AND 14)
);
CREATE INDEX "ReportingRoutine_clientId_enabled_nextDueAt_idx" ON "ReportingRoutine"("clientId","enabled","nextDueAt");
CREATE TABLE "ReportingRoutineCompletion" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "routineId" TEXT NOT NULL REFERENCES "ReportingRoutine"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "evidenceKey" TEXT NOT NULL,
 "source" TEXT NOT NULL CHECK ("source" IN ('MANUAL','EMAIL')),
 "reportId" TEXT,
 "sentAt" TIMESTAMP(3) NOT NULL,
 "dueAt" TIMESTAMP(3) NOT NULL,
 "cycleToken" TEXT NOT NULL,
 "completedCycleToken" TEXT NOT NULL,
 "previousJson" TEXT NOT NULL,
 "undoneAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "ReportingRoutineCompletion_evidenceKey_key" ON "ReportingRoutineCompletion"("evidenceKey");
CREATE INDEX "ReportingRoutineCompletion_routineId_createdAt_idx" ON "ReportingRoutineCompletion"("routineId","createdAt");
