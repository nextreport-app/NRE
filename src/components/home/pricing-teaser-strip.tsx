"use client";

import Link from "next/link";
import { usePricingCurrency } from "@/components/pricing-currency-provider";
import { useSiteCopy } from "@/hooks/use-site-copy";
import { useHomeCopy } from "@/hooks/use-home-copy";
import { getPlanDisplayName } from "@/lib/plan-labels";

import { formattedPlanPrice } from "@/lib/plan-pricing";

export function PricingTeaserStrip() {
  const { marketing } = useSiteCopy();
  const { home } = useHomeCopy();
  const { currency } = usePricingCurrency();
  const perMonth = home.pricing.perMonth;
  const plans = [
    { id: "starter", clients: 10 },
    { id: "professional", clients: 50 },
    { id: "agency_plus", clients: 100 },
  ] as const;

  return (
    <section className="nre-pricing-teaser border-y border-navy-border bg-navy-panel px-6 py-14 sm:py-16" aria-labelledby="pricing-teaser-heading">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <h2 id="pricing-teaser-heading" className="text-2xl font-semibold text-ink sm:text-3xl">{marketing.pricingTitle}</h2>
            <p className="mt-3 text-base text-ink-secondary">{marketing.pricingSubtitle}</p>
          </div>
          <Link href="/pricing" className="nre-hero-cta-primary inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold">
            View pricing <span aria-hidden="true">→</span>
          </Link>
        </div>
        <dl className="mt-8 grid gap-4 sm:grid-cols-3">
          {plans.map(plan => (
            <div key={plan.id} className="nre-plan-summary rounded-xl border border-navy-border p-5">
              <dt className="text-base font-semibold text-ink">{getPlanDisplayName(plan.id)}</dt>
              <dd className="mt-3"><span className="text-3xl font-bold tracking-tight text-ink">{formattedPlanPrice(plan.id, currency)}</span><span className="text-sm text-ink-secondary">{perMonth}</span></dd>
              <dd className="mt-2 text-sm text-ink-secondary">Up to {plan.clients} client workspaces</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
