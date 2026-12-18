-- New table only: existing clients, tasks, schedules and frozen emails are untouched.
CREATE TABLE "ClientReportDeliveryProfile" (
 "clientId" TEXT NOT NULL PRIMARY KEY REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "settingsJson" TEXT NOT NULL,
 "version" TEXT NOT NULL,
 "updatedAt" TIMESTAMP(3) NOT NULL
);
