import { enforceRateLimit } from "@/lib/usage-rate-limit";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { applyCapturedPayment } from "@/lib/billing-entitlements";
import { isPlanId, verifyPaymentSignature, verifySubscriptionPaymentSignature } from "@/lib/razorpay";
import { apiErrorResponse } from "@/lib/api-error";
import { sendSubscriptionConfirmedEmail } from "@/lib/billing-user-emails";
import { sendAdminPaymentAlert, sendAdminPaymentReview } from "@/lib/admin-billing-alerts";

/**
 * The only place a user's plan actually changes. The frontend reporting a
 * successful Razorpay Checkout callback is NEVER sufficient on its own —
 * every payment is re-verified here, server-side, against Razorpay's own
 * HMAC-SHA256 signature scheme before touching the database. A request
 * with a missing/wrong/forged signature is rejected outright and the
 * user's plan is left untouched.
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const throttle = await enforceRateLimit("payment-verification", session.user.id, 20, 60);
  if (throttle) return throttle;
  const body = await req.json().catch(() => null);
  const {
    razorpay_payment_id,
    razorpay_order_id,
    razorpay_subscription_id,
    razorpay_signature,
    planId,
  } = body ?? {};

  if (
    typeof razorpay_payment_id !== "string" ||
    !razorpay_payment_id ||
    typeof razorpay_signature !== "string" ||
    !razorpay_signature ||
    !isPlanId(planId)
  ) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const isSubscriptionFlow =
    typeof razorpay_subscription_id === "string" && razorpay_subscription_id.length > 0;
  const isOrderFlow = typeof razorpay_order_id === "string" && razorpay_order_id.length > 0;

  if (!isSubscriptionFlow && !isOrderFlow) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  // .trim() for the same reason as lib/razorpay.ts's razorpayClient() —
  // guards against a trailing newline/space from copy-pasting the secret.
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keySecret) {
    return NextResponse.json({ error: "Payments are not configured" }, { status: 500 });
  }

  const valid = isSubscriptionFlow
    ? verifySubscriptionPaymentSignature(
        razorpay_payment_id,
        razorpay_subscription_id,
        razorpay_signature,
        keySecret,
      )
    : verifyPaymentSignature(razorpay_order_id!, razorpay_payment_id, razorpay_signature, keySecret);

  if (!valid) {
    return NextResponse.json({ error: "Signature mismatch" }, { status: 400 });
  }

  try {
    const entitlement = await applyCapturedPayment(razorpay_payment_id,
      isSubscriptionFlow ? razorpay_subscription_id : razorpay_order_id, session.user.id);
    if (entitlement.review) {
      await sendAdminPaymentReview(entitlement.review);
      return NextResponse.json({
        needsReview: true,
        error: entitlement.review.status === "overlap"
          ? "Your payment was captured and needs review. We kept your current access. Contact support before paying again."
          : "Your payment was captured but the subscription is inactive. Contact support before paying again.",
      }, { status: 409 });
    }

    const email = session.user.email ?? "unknown";
    if (entitlement.newlyApplied && email !== "unknown") {
      await sendSubscriptionConfirmedEmail({ userId: session.user.id, paymentId: razorpay_payment_id, to: email, name: session.user.name, planId: entitlement.planId }).catch(err => console.error("[billing:confirmation-queue]", err));
    }

    // Owner notification failures must not turn a verified purchase into a checkout error.
    // The signed webhook remains retryable and uses the same persisted payment key.
    await sendAdminPaymentAlert(razorpay_payment_id).catch(err => console.error("[billing:admin-alert-queue]", err));
    return NextResponse.json({ success: true });
  } catch (err) {
    return apiErrorResponse(err, "payments:verify");
  }
}
