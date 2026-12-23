"use client";

import { createContext, useContext, type ReactNode } from "react";
import { countryCodeToCurrency, type PricingCurrency } from "@/lib/currency";

type PricingCurrencyContextValue = { currency: PricingCurrency; ready: boolean };
const PricingCurrencyContext = createContext<PricingCurrencyContextValue | null>(null);

/** Subscription prices follow the current trusted edge country, never browser preferences. */
export function PricingCurrencyProvider({ children, initialVisitorCountryCode = null }: {
  children: ReactNode;
  initialVisitorCountryCode?: string | null;
}) {
  const currency = countryCodeToCurrency(initialVisitorCountryCode);
  return <PricingCurrencyContext.Provider value={{ currency, ready: true }}>{children}</PricingCurrencyContext.Provider>;
}
export function usePricingCurrency(): PricingCurrencyContextValue {
  const ctx = useContext(PricingCurrencyContext);
  if (!ctx) throw new Error("usePricingCurrency must be used within PricingCurrencyProvider");
  return ctx;
}
export function usePricingCurrencyOptional(): PricingCurrencyContextValue | null {
  return useContext(PricingCurrencyContext);
}
