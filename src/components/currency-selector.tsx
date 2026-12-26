"use client";
import { PRICING_CURRENCY_LABELS, type PricingCurrency } from "@/lib/currency";
import { usePricingCurrencyOptional } from "@/components/pricing-currency-provider";

/** Read-only regional billing currency, shared by Pricing and checkout. */
export function CurrencySelector({ compact = false, className = "" }: { compact?: boolean; className?: string }) {
  const ctx = usePricingCurrencyOptional();
  if (!ctx) return null;
  return <span className={`inline-flex min-h-9 font-system items-center rounded-full border border-navy-border bg-navy-panel px-3 font-medium text-ink ${compact ? "text-xs" : "text-sm"} ${className}`} aria-label="Billing currency">{PRICING_CURRENCY_LABELS[ctx.currency]}</span>;
}
export function pricingCurrencySymbol(currency: PricingCurrency): string { return currency === "INR" ? "₹" : "USD"; }
