ALTER TABLE "Client"
ADD COLUMN "reportNotificationsOverride" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "slackWebhookUrl" TEXT,
ADD COLUMN "automationWebhookUrl" TEXT;
