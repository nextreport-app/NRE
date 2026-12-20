import { headers } from "next/headers";

/** ISO 3166-1 alpha-2 country code from the configured edge proxy (e.g. IN, US). */
export async function getVisitorCountryCode(): Promise<string | null> {
  return visitorCountryCodeFromHeaders(await headers());
}

export function visitorCountryCodeFromHeaders(h: Pick<Headers, "get">): string | null {
  const code = (h.get("cf-ipcountry") ?? h.get("x-vercel-ip-country"))?.trim().toUpperCase();
  return code && /^[A-Z]{2}$/.test(code) && code !== "XX" ? code : null;
}

export function isIndiaCountryCode(countryCode: string | null | undefined): boolean {
  return countryCode?.trim().toUpperCase() === "IN";
}

/** TikTok connections/reporting are unavailable to visitors detected in India. */
export function shouldShowTikTokToVisitor(countryCode: string | null | undefined): boolean {
  return !isIndiaCountryCode(countryCode);
}

export async function shouldShowTikTokForCurrentVisitor(): Promise<boolean> {
  return shouldShowTikTokToVisitor(await getVisitorCountryCode());
}
