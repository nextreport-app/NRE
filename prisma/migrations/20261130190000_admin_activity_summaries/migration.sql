-- No historical login timestamps are invented.
ALTER TABLE "User" ADD COLUMN "lastLoginAt" TIMESTAMP(3),
  ADD COLUMN "totalCompletedReports" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "firstCompletedReportAt" TIMESTAMP(3),
  ADD COLUMN "firstReportDateEstimated" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "reportHistoryIncomplete" BOOLEAN NOT NULL DEFAULT true;
-- Snapshot the surviving evidence before the 90-day event purge. Include retained
-- reports without receipts, but never count a report twice. Older deleted data is
-- unrecoverable, so all existing accounts are explicitly marked incomplete.
UPDATE "Report" SET "completedAt" = "createdAt" WHERE "status" = 'COMPLETE' AND "completedAt" IS NULL;
WITH evidence AS (
  SELECT "reportId", "userId", "occurredAt", "legacy" FROM "ReportGenerationEvent" WHERE "outcome" = 'COMPLETE'
  UNION ALL
  SELECT r."id", c."userId", COALESCE(r."completedAt", r."createdAt"), true
  FROM "Report" r JOIN "Client" c ON c."id" = r."clientId"
  WHERE r."status" = 'COMPLETE' AND NOT EXISTS (
    SELECT 1 FROM "ReportGenerationEvent" e WHERE e."reportId" = r."id" AND e."outcome" = 'COMPLETE'
  )
), totals AS (
  SELECT "userId", COUNT(*)::integer AS count, MIN("occurredAt") AS first FROM evidence GROUP BY "userId"
), estimates AS (
  SELECT t."userId", bool_or(e."legacy") AS estimated FROM totals t JOIN evidence e ON e."userId" = t."userId" AND e."occurredAt" = t.first GROUP BY t."userId"
)
UPDATE "User" u SET "totalCompletedReports" = t.count, "firstCompletedReportAt" = t.first, "firstReportDateEstimated" = est.estimated
FROM totals t JOIN estimates est ON est."userId" = t."userId" WHERE u."id" = t."userId";
-- Accounts created after this migration have full tracking from signup.
ALTER TABLE "User" ALTER COLUMN "reportHistoryIncomplete" SET DEFAULT false;

-- First completion stamps update totals in the same transaction, even while old
-- and new application instances overlap during deployment. Report regeneration
-- cannot increment again once its completion stamp is set.
CREATE FUNCTION record_user_report_completion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "User" u SET
    "totalCompletedReports" = u."totalCompletedReports" + 1,
    "firstCompletedReportAt" = LEAST(COALESCE(u."firstCompletedReportAt", NEW."completedAt"), NEW."completedAt"),
    "firstReportDateEstimated" = CASE WHEN u."firstCompletedReportAt" IS NULL OR u."firstCompletedReportAt" > NEW."completedAt" THEN false ELSE u."firstReportDateEstimated" END
  FROM "Client" c WHERE c."id" = NEW."clientId" AND u."id" = c."userId";
  RETURN NEW;
END;
$$;
CREATE TRIGGER report_first_completion_summary AFTER UPDATE OF "completedAt" ON "Report"
FOR EACH ROW WHEN (OLD."completedAt" IS NULL AND NEW."completedAt" IS NOT NULL)
EXECUTE FUNCTION record_user_report_completion();
