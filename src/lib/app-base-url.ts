/** Canonical app origin for absolute asset URLs in emails and share pages. */
export function appBaseUrl(): string {
  const explicit =
    process.env.NEXTAUTH_URL?.trim() ||
    process.env.AUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (explicit) return new URL(explicit).origin;
  if (process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production") {
    return "https://nextreport.net";
  }

  const vercel = process.env.VERCEL_URL?.trim();
  if (vercel) return `https://${vercel.replace(/\/$/, "")}`;
  return "http://127.0.0.1:3000";
}

/** OAuth URLs must use the public origin, not Next's loopback listener behind a proxy. */
export function oauthAppOrigin(requestUrl: string): string {
  const configured = process.env.NEXTAUTH_URL?.trim() || process.env.AUTH_URL?.trim();
  const url = new URL(configured || requestUrl);
  if (url.protocol !== "https:" && url.protocol !== "http:")
    throw new Error("OAuth app origin must use HTTP or HTTPS.");
  return url.origin;
}
