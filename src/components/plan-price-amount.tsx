import type { PricingCurrency } from "@/lib/currency";
import type { BillablePlanId } from "@/lib/plan-labels";
import { amountForCurrency, formattedPlanPrice, type BillingInterval } from "@/lib/plan-pricing";
import { groupSmallInteger } from "@/lib/small-integer";

/** Keep the amount prominent while making international currency explicit. */
export function PlanPriceAmount({ planId, currency, interval = "monthly" }: {
  planId: BillablePlanId;
  currency: PricingCurrency;
  interval?: BillingInterval;
}) {
  const price = amountForCurrency(planId, currency, interval) / 100;
  const amount = groupSmallInteger(price) ?? price.toLocaleString(currency === "INR" ? "en-IN" : "en-US", {
    maximumFractionDigits: 2,
  });
  return <span className="inline-flex items-baseline gap-0.5 whitespace-nowrap">
    <span className="sr-only font-system">{formattedPlanPrice(planId, currency, interval)}</span>
    <span aria-hidden="true" className="font-system text-sm font-normal">{currency === "INR" ? "₹" : "$"}</span>
    <span aria-hidden="true" className="font-sans font-normal tracking-tight">{amount}</span>
    {currency === "USD" && <span aria-hidden="true" className="ml-0.5 text-xs font-medium">USD</span>}
  </span>;
}
