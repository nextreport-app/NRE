import { NextResponse } from "next/server";
import { applyCapturedPayment } from "@/lib/billing-entitlements";
import { sendSubscriptionConfirmedEmail } from "@/lib/billing-user-emails";
import { sendAdminPaymentAlert, sendAdminPaymentReview } from "@/lib/admin-billing-alerts";

/** Caller must authenticate the user and verify the callback or independently resolve a provider invoice. */
export async function confirmCheckout(
  user: { id: string; email?: string | null; name?: string | null },
  checkoutId: string,
  paymentId: string,
) {
  const entitlement = await applyCapturedPayment(paymentId, checkoutId, user.id);
  if (entitlement.review) {
    await sendAdminPaymentReview(entitlement.review);
    return NextResponse.json({
      needsReview: true,
      error: entitlement.review.status === "overlap"
        ? "Your payment was captured and needs review. We kept your current access. Contact support before paying again."
        : "Your payment was captured but the subscription is inactive. Contact support before paying again.",
    }, { status: 409 });
  }

  const email = user.email ?? "unknown";
  if (entitlement.newlyApplied && email !== "unknown") {
    await sendSubscriptionConfirmedEmail({ userId: user.id, paymentId: paymentId, to: email, name: user.name, planId: entitlement.planId }).catch(err => console.error("[billing:confirmation-queue]", err));
  }

  // Owner notification failures must not turn a verified purchase into a checkout error.
  // The signed webhook remains retryable and uses the same persisted payment key.
  await sendAdminPaymentAlert(paymentId).catch(err => console.error("[billing:admin-alert-queue]", err));
  return NextResponse.json({ success: true });
}
