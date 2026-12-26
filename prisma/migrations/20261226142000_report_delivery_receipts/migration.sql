CREATE INDEX "EmailDelivery_providerId_idx" ON "EmailDelivery"("providerId");
CREATE TABLE "ReportDeliveryReceipt" (
    "deliveryKey" TEXT NOT NULL,
    "recipientSlot" INTEGER NOT NULL,
    "state" TEXT NOT NULL,
    "precedence" INTEGER NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ReportDeliveryReceipt_pkey" PRIMARY KEY ("deliveryKey","recipientSlot"),
    CONSTRAINT "ReportDeliveryReceipt_deliveryKey_fkey" FOREIGN KEY ("deliveryKey")
        REFERENCES "EmailDelivery"("key") ON DELETE CASCADE ON UPDATE CASCADE
);
