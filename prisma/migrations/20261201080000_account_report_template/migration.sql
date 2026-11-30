-- This initializes only the account preference; existing client/report designs stay intact.
ALTER TABLE "User" ADD COLUMN "defaultReportTemplate" "ReportTemplate" NOT NULL DEFAULT 'DARK';
