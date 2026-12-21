CREATE TABLE "CoachCapture" (
 "experimentId" TEXT PRIMARY KEY REFERENCES "PerformanceExperiment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "captureEnabled" BOOLEAN NOT NULL DEFAULT true,
 "emailEnabled" BOOLEAN NOT NULL DEFAULT false,
 "dueAt" TIMESTAMP(3) NOT NULL,
 "nextAttemptAt" TIMESTAMP(3) NOT NULL,
 "reminderAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "state" TEXT NOT NULL DEFAULT 'waiting',
 "attempts" INTEGER NOT NULL DEFAULT 0,
 "leaseUntil" TIMESTAMP(3),
 "claimId" TEXT,
 "capturedJson" TEXT,
 "errorCode" TEXT,
 "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "CoachCapture_nextAttemptAt_leaseUntil_idx" ON "CoachCapture"("nextAttemptAt", "leaseUntil");
