import { prisma } from "./prisma";
import { razorpayClient } from "./razorpay";
import { ServiceError } from "./service-error";

function reference(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

/** A signed event identifies a refund. Only the provider can confirm its final amount. */
export async function reconcileProcessedRefund(id: unknown, eventPaymentId: unknown, paymentId?: unknown) {
  if (!reference(id) || !reference(eventPaymentId) ||
      (paymentId !== undefined && paymentId !== eventPaymentId)) {
    throw new ServiceError("Invalid refund references.", 400);
  }

  // Processed refunds are immutable. A signed redelivery for the same
  // payment needs no provider reads. Keep the locked check below for races.
  const recorded = await prisma.billingRefund.findUnique({ where: { id }, select: { paymentId: true } });
  if (recorded) {
    if (recorded.paymentId !== eventPaymentId) throw new ServiceError("Refund record mismatch.", 409);
    return;
  }

  const client = razorpayClient();
  const refund = await client.refunds.fetch(id);
  if (refund.id !== id || refund.payment_id !== eventPaymentId)
    throw new ServiceError("Refund does not match the payment.", 409);
  if (refund.status !== "processed")
    throw new ServiceError("Refund processing not confirmed. Retry later.", 503);

  const payment = await client.payments.fetch(eventPaymentId);
  if (payment.id !== eventPaymentId || !["captured", "refunded"].includes(payment.status))
    throw new ServiceError("Payment is not ready for reconciliation.", 503);

  // Resolve from the payment, including when our capture event hasn't arrived.
  let checkoutId = payment.order_id;
  if (payment.invoice_id) {
    const invoice = await client.invoices.fetch(payment.invoice_id) as { id?: string; subscription_id?: string };
    if (invoice.id !== undefined && invoice.id !== payment.invoice_id)
      throw new ServiceError("Refund invoice mismatch.", 409);
    if (invoice.subscription_id) checkoutId = invoice.subscription_id;
  }
  if (!reference(checkoutId)) throw new ServiceError("Refund checkout not available.", 503);
  const checkout = await prisma.billingCheckout.findUnique({ where: { id: checkoutId } });
  if (!checkout) throw new ServiceError("Refund checkout not recorded yet. Retry or reconcile.", 503);
  const amount = refund.amount;
  if (refund.currency !== checkout.currency || payment.currency !== checkout.currency ||
      Number(payment.amount) !== checkout.amount || typeof amount !== "number" ||
      !Number.isSafeInteger(amount) || amount <= 0 || amount > checkout.amount) {
    throw new ServiceError("Refund amount or currency mismatch.", 409);
  }

  return prisma.$transaction(async tx => {
    // Match capture's lock order. Two refunds on different checkouts for the
    // same account must see one another before choosing the remaining expiry.
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${checkout.userId} FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "BillingCheckout" WHERE "id" = ${checkout.id} FOR UPDATE`;
    const applied = await tx.billingPayment.findUnique({ where: { id: eventPaymentId } });
    if (applied && (applied.checkoutId !== checkout.id || applied.userId !== checkout.userId))
      throw new ServiceError("Payment owner mismatch.", 409);

    const prior = await tx.billingRefund.findUnique({ where: { id } });
    if (prior) {
      if (prior.paymentId !== eventPaymentId || prior.checkoutId !== checkout.id ||
          prior.currency !== checkout.currency || prior.amount !== amount)
        throw new ServiceError("Refund record mismatch.", 409);
      return;
    }
    const total = await tx.billingRefund.aggregate({
      where: { paymentId: eventPaymentId }, _sum: { amount: true },
    });
    const processed = (total._sum.amount ?? 0) + amount;
    if (processed > checkout.amount)
      throw new ServiceError("Processed refunds would exceed the payment.", 409);
    await tx.billingRefund.create({
      data: { id, checkoutId: checkout.id, paymentId: eventPaymentId, amount, currency: checkout.currency },
    });
    if (!applied || processed !== checkout.amount) return;

    // Only the payment backing the current expiry can shorten it. Never
    // extend access, change a replacement plan or cancel a provider mandate.
    const now = new Date();
    if (applied.paidThrough <= now) return;
    const owner = await tx.user.findUnique({
      where: { id: checkout.userId }, select: { planId: true, paidThrough: true },
    });
    if (owner?.planId !== checkout.planId || owner.paidThrough?.getTime() !== applied.paidThrough.getTime()) return;

    // Invoice periods can overlap. Subtracting one month would erase valid
    // time for a different payment or restore a previously refunded period.
    const [remaining] = await tx.$queryRaw<Array<{ paidThrough: Date | null }>>`
      SELECT MAX(p."paidThrough") AS "paidThrough"
      FROM "BillingPayment" p
      JOIN "BillingCheckout" c ON c.id = p."checkoutId" AND c."userId" = p."userId"
      WHERE p."userId" = ${checkout.userId} AND c."planId" = ${checkout.planId}
        AND p."paidThrough" > ${now} AND p."paidThrough" <= ${applied.paidThrough}
        AND p.id <> ${eventPaymentId}
        AND COALESCE((SELECT SUM(r.amount) FROM "BillingRefund" r
                      WHERE r."paymentId" = p.id AND r."checkoutId" = c.id), 0) < c.amount
    `;
    await tx.user.update({
      where: { id: checkout.userId }, data: { paidThrough: remaining.paidThrough },
    });
  });
}
