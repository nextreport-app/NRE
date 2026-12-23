import { countryCodeToCurrency } from "@/lib/currency";
import { visitorCountryCodeFromHeaders } from "@/lib/visitor-geo";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { apiErrorResponse } from "@/lib/api-error";
import { getRazorpayPlanId, isBillingInterval, isPlanId } from "@/lib/razorpay";
import { createRazorpaySubscription, isRazorpaySubscriptionsConfigured } from "@/lib/razorpay-subscriptions";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const throttle = await enforceRateLimit("billing-checkout", session.user.id, 5, 600);
  if (throttle) return throttle;

  if (!isRazorpaySubscriptionsConfigured()) {
    return NextResponse.json(
      { error: "Recurring subscriptions are not configured.", useOrders: true },
      { status: 503 },
    );
  }

  const body = await req.json().catch(() => null);
  const planId = body?.planId;
  if (!isPlanId(planId)) {
    return NextResponse.json({ error: "Invalid plan" }, { status: 400 });
  }

  const currency = countryCodeToCurrency(visitorCountryCodeFromHeaders(req.headers));
  if (body?.currency != null && body.currency !== currency) return NextResponse.json(
    { error: "Pricing currency changed for your location. Reload Pricing before starting checkout." },
    { status: 409 },
  );
  const interval = isBillingInterval(body?.interval) ? body.interval : "monthly";
  if (!getRazorpayPlanId(planId, currency, interval)) return NextResponse.json({ error: "Recurring checkout is unavailable for this option. Use a one-time payment.", useOrders: true }, { status: 503 });
  const email = session.user.email;
  if (!email) {
    return NextResponse.json({ error: "Account email is required for billing." }, { status: 400 });
  }

  try {
    const result = await createRazorpaySubscription({
      userId: session.user.id,
      email,
      name: session.user.name,
      planId,
      currency,
      interval,
    });

    return NextResponse.json({
      mode: "subscription",
      subscription_id: result.subscriptionId,
      planId: result.planId,
      interval: result.interval,
      currency: result.currency,
    });
  } catch (err) {
    return apiErrorResponse(err, "payments:create-subscription");
  }
}
