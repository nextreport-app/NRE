CREATE TABLE "CompassSchedule" (
  "clientId" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "days" INTEGER NOT NULL DEFAULT 7,
  "time" TEXT NOT NULL DEFAULT '12:00',
  "timezone" TEXT NOT NULL,
  "cycleToken" TEXT NOT NULL,
  "nextDueAt" TIMESTAMP(3) NOT NULL,
  "leaseUntil" TIMESTAMP(3),
  "lastRunAt" TIMESTAMP(3),
  "lastOutcome" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CompassSchedule_pkey" PRIMARY KEY ("clientId"),
  CONSTRAINT "CompassSchedule_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CompassSchedule_days_check" CHECK ("days" IN (7,30)),
  CONSTRAINT "CompassSchedule_time_check" CHECK ("time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);
CREATE INDEX "CompassSchedule_enabled_nextDueAt_idx" ON "CompassSchedule"("enabled", "nextDueAt");
