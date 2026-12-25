"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PricingCurrency } from "@/lib/currency";
import type { BillingInterval } from "@/lib/razorpay";
import { getPlanDisplayName, type BillablePlanId } from "@/lib/plan-labels";

import { loadRazorpayCheckout } from "@/lib/razorpay-checkout";

const UNCONFIRMED_PAYMENT = "We couldn’t confirm your payment yet. Don’t pay again. Check Billing and contact support if your plan hasn’t updated.";

const PLAN_NAMES: Record<BillablePlanId, string> = {
  starter: getPlanDisplayName("starter"),
  professional: getPlanDisplayName("professional"),
  agency_plus: getPlanDisplayName("agency_plus"),
};

interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_signature: string;
  razorpay_order_id?: string;
  razorpay_subscription_id?: string;
}

interface RazorpayCheckoutOptions {
  key: string;
  name: string;
  description: string;
  amount?: number;
  currency?: string;
  order_id?: string;
  subscription_id?: string;
  prefill?: { name?: string; email?: string };
  theme?: { color?: string };
  handler: (response: RazorpaySuccessResponse) => void;
  modal?: { ondismiss?: () => void };
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: "payment.failed", handler: (response: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => RazorpayCheckoutInstance;
  }
}

export function SubscribeButton({
  planId,
  label,
  loadingLabel,
  className,
  loggedIn,
  userEmail,
  userName,
  currency = "INR",
  interval = "monthly",
}: {
  planId: BillablePlanId;
  /** Defaults to "Subscribe" — callers pass e.g. "Upgrade to Professional" for the upgrade-prompt/billing contexts. */
  label?: string;
  loadingLabel?: string;
  className?: string;
  /** Anonymous visitors (this button also renders on the public /pricing page) get sent to log in first rather than hitting a 401 from create-order. */
  loggedIn: boolean;
  userEmail?: string | null;
  userName?: string | null;
  /** Which currency to charge in — defaults to INR when omitted; paywall, billing, and upgrade flows pass the visitor's selected currency from SubscribeCheckoutControls. Checkout charges the selected currency; the card issuer may convert it to the customer’s local currency. */
  currency?: PricingCurrency;
  interval?: BillingInterval;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [confirmationPending, setConfirmationPending] = useState(false);

  async function handleClick() {
    if (!loggedIn) {
      router.push(`/login?callbackUrl=${encodeURIComponent("/pricing")}`);
      return;
    }

    setError(null);
    setLoading(true);

    const scriptReady = await loadRazorpayCheckout();
    if (!scriptReady || !window.Razorpay) {
      setError("Could not load the payment form. Check your connection and try again.");
      setLoading(false);
      return;
    }

    type CheckoutData =
      | { mode: "subscription"; subscription_id: string; planId: BillablePlanId }
      | { mode: "order"; order_id: string; amount: number; currency: string; planId: BillablePlanId };

    let checkoutData: CheckoutData;
    try {
      const subscriptionRes = await fetch("/api/payments/create-subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, currency, interval }),
      });
      const subscriptionJson = await subscriptionRes.json().catch(() => ({}));

      if (subscriptionRes.ok && subscriptionJson.subscription_id) {
        checkoutData = {
          mode: "subscription",
          subscription_id: subscriptionJson.subscription_id,
          planId: subscriptionJson.planId ?? planId,
        };
      } else if (subscriptionRes.status === 503 && subscriptionJson.useOrders) {
        const orderRes = await fetch("/api/payments/create-order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ planId, currency, interval }),
        });
        const orderJson = await orderRes.json();
        if (!orderRes.ok) {
          setError(orderJson.error || "Could not start checkout. Please try again.");
          setLoading(false);
          return;
        }
        checkoutData = {
          mode: "order",
          order_id: orderJson.order_id,
          amount: orderJson.amount,
          currency: orderJson.currency,
          planId: orderJson.planId ?? planId,
        };
      } else {
        setError(subscriptionJson.error || "Could not start checkout. Please try again.");
        setLoading(false);
        return;
      }
    } catch {
      setError("Could not reach the server to start checkout. Please try again.");
      setLoading(false);
      return;
    }

    const checkoutOptions: RazorpayCheckoutOptions = {
      // .trim() guards against a trailing newline/space from copy-pasting
      // the value into Vercel's env var UI — see lib/razorpay.ts.
      key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim() ?? "",
      name: "NextReport",
      description: `${PLAN_NAMES[planId]} — ${currency} — ${interval === "annual" ? "1 year" : "1 month"}${checkoutData.mode === "order" ? ", one-time payment; no auto-renewal" : ", auto-renews until cancelled"}`,
      prefill: { name: userName ?? undefined, email: userEmail ?? undefined },
      theme: { color: "#4a90d9" },
      handler: async (response) => {
        try {
          let verifyRes = await fetch("/api/payments/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...response, planId: checkoutData.planId }),
          });
          let verifyData = await verifyRes.json();
          if (!verifyData.success && !verifyData.needsReview && checkoutData.mode === "subscription" &&
              (verifyRes.status === 400 || verifyRes.status === 409)) {
            // A mandate may finish before the first invoice is captured. Use
            // the original server checkout, never the callback's payment ID.
            for (const delay of [0, 2000, 5000]) {
              if (delay) await new Promise(resolve => setTimeout(resolve, delay));
              verifyRes = await fetch("/api/payments/reconcile-subscription", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ checkoutId: checkoutData.subscription_id }),
              });
              verifyData = await verifyRes.json();
              if (verifyRes.status !== 202) break;
            }
          }
          if (!verifyRes.ok || !verifyData.success) {
            // An e-mandate authorization can precede the invoice payment.
            // Never infer access from the browser or invite a second purchase.
            setConfirmationPending(true);
            setError(verifyRes.status === 409 && verifyData.needsReview === true
              ? verifyData.error
              : UNCONFIRMED_PAYMENT);
            setLoading(false);
            return;
          }
          router.push("/dashboard");
        } catch {
          setConfirmationPending(true);
          setError(UNCONFIRMED_PAYMENT);
          setLoading(false);
        }
      },
      modal: {
        // The user closed the checkout modal without paying — not an
        // error, just back to normal.
        ondismiss: () => setLoading(false),
      },
    };

    if (checkoutData.mode === "subscription") {
      checkoutOptions.subscription_id = checkoutData.subscription_id;
    } else {
      checkoutOptions.order_id = checkoutData.order_id;
      checkoutOptions.amount = checkoutData.amount;
      checkoutOptions.currency = checkoutData.currency;
    }

    try {
      const razorpay = new window.Razorpay(checkoutOptions);

      razorpay.on("payment.failed", (response) => {
        setError(response.error?.description || "Payment failed. Please try again or use a different payment method.");
        setLoading(false);
      });

      razorpay.open();
    } catch {
      setError("The payment form could not open. Contact support before starting another checkout.");
      setLoading(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={confirmationPending ? () => router.push("/billing") : handleClick}
        disabled={loading}
        aria-busy={loading || undefined}
        className={className ?? "rounded-md bg-dash-accent px-5 py-2.5 text-sm font-medium text-dash-ink hover:bg-dash-accent-hover disabled:opacity-60"}
      >
        {confirmationPending ? "Check billing status" : loading ? (loadingLabel ?? "Redirecting…") : (label ?? `Subscribe to ${PLAN_NAMES[planId]}`)}
      </button>
      {error && <p role="alert" className="mt-2 text-[13px] text-red-700 dark:text-red-300">{error}</p>}
    </div>
  );
}
