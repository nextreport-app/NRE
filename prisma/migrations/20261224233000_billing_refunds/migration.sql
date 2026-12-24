CREATE TABLE "BillingRefund" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "checkoutId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL CHECK ("amount" > 0),
    "currency" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BillingRefund_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BillingRefund_checkoutId_fkey" FOREIGN KEY ("checkoutId")
        REFERENCES "BillingCheckout"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "BillingRefund_paymentId_idx" ON "BillingRefund"("paymentId");
CREATE INDEX "BillingRefund_checkoutId_idx" ON "BillingRefund"("checkoutId");
