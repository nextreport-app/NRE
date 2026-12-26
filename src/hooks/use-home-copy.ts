"use client";

import { useEffect, useState } from "react";
import { useSiteTheme } from "@/components/site-theme-provider";
import { HOME_EN } from "@/lib/home-i18n/en";
import type { SiteLocaleId } from "@/lib/site-theme";

type Copy = { locale: SiteLocaleId; home: typeof HOME_EN };
const translations = new Map<SiteLocaleId, Promise<Copy>>();

function translatedCopy(locale: SiteLocaleId) {
  let result = translations.get(locale);
  if (!result) {
    // All sections share one import and one merged dictionary per language.
    result = import("@/lib/home-i18n")
      .then(({ homeCopy }) => ({ locale, home: homeCopy(locale) }))
      .catch(() => {
        translations.delete(locale);
        return { locale, home: HOME_EN };
      });
    translations.set(locale, result);
  }
  return result;
}

export function useHomeCopy() {
  const { locale } = useSiteTheme();
  const [copy, setCopy] = useState<Copy | null>(null);
  useEffect(() => {
    if (locale === "en") return;
    let active = true;
    void translatedCopy(locale).then(result => {
      if (active) setCopy(result);
    });
    return () => { active = false; };
  }, [locale]);
  return { home: copy?.locale === locale ? copy.home : HOME_EN };
}
