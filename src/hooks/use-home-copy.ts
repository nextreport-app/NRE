"use client";

import { useSiteTheme } from "@/components/site-theme-provider";
import { homeCopy } from "@/lib/home-i18n";

/** Keep homepage and pricing translations out of the shared workspace shell. */
export function useHomeCopy() {
  const { locale } = useSiteTheme();
  return { home: homeCopy(locale) };
}
