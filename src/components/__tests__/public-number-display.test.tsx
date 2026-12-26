import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { HERO_SAMPLE_VALUES } from "@/lib/marketing-report-sample";
import { amountForCurrency, formattedPlanPrice } from "@/lib/plan-pricing";
import { groupSmallInteger } from "@/lib/small-integer";
import { PlanPriceAmount } from "../plan-price-amount";

it("keeps the eight illustrative homepage metrics in sync", () => {
  expect(HERO_SAMPLE_VALUES).toEqual(["$480", "40,000", "80,000", "120", "$4.00", "2.00%", "1,200", "$0.30"]);
});

it("uses the fast path only where both locales agree", () => {
  for (const n of [0, 9, 999, 1_000, 9_999, 10_000, 99_999]) {
    expect(groupSmallInteger(n)).toBe(n.toLocaleString("en-US"));
    expect(groupSmallInteger(n)).toBe(n.toLocaleString("en-IN"));
  }
  for (const n of [-0, -42, 1.25, 100_000, 1_000_000, NaN, Infinity]) {
    expect(groupSmallInteger(n)).toBeNull();
  }
});

for (const currency of ["INR", "USD"] as const) {
  for (const interval of ["monthly", "annual"] as const) {
    it.each(["starter", "professional", "agency_plus"] as const)(
      `keeps the visible and accessible ${interval} ${currency} price for %s`,
      (planId) => {
        const price = amountForCurrency(planId, currency, interval) / 100;
        const locale = currency === "INR" ? "en-IN" : "en-US";
        const label = price.toLocaleString(locale, {
          style: "currency", currency, currencyDisplay: currency === "USD" ? "code" : "symbol",
          minimumFractionDigits: Number.isInteger(price) ? 0 : 2, maximumFractionDigits: 2,
        });
        const html = renderToStaticMarkup(<PlanPriceAmount {...{ planId, currency, interval }} />);
        expect(formattedPlanPrice(planId, currency, interval)).toBe(label);
        expect(html).toContain(`class="sr-only font-system">${label}</span>`);
        expect(html).toContain(`>${price.toLocaleString(locale, { maximumFractionDigits: 2 })}</span>`);
      },
    );
  }
}
