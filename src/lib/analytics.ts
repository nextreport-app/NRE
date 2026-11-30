/** No private routes, report tokens, sensitive query strings, emails, or form contents in analytics. */
export const ANALYTICS_CONSENT_KEY = "nre.analytics-consent.v1";
export const ANALYTICS_PREFERENCES_EVENT = "nre:open-analytics-preferences";
export const ANALYTICS_PUBLIC_PATHS = new Set([
  "/",
  "/pricing",
  "/how-it-works",
  "/help/download",
  "/help/metrics",
  "/help/objectives",
  "/about",
  "/contact",
  "/book-demo",
  "/refer",
  "/feedback",
  "/privacy",
  "/terms",
  "/data-deletion",
]);
export function validGaMeasurementId(id: string): boolean {
  return /^G-[A-Z0-9]+$/.test(id);
}
export function analyticsPageLocation(
  origin: string,
  pathname: string,
  search = "",
): string | null {
  if (!ANALYTICS_PUBLIC_PATHS.has(pathname)) return null;
  const safe = new URLSearchParams();
  const params = new URLSearchParams(search);
  for (const key of [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_id",
    "utm_content",
    "utm_term",
  ]) {
    const value = params.get(key);
    if (value && /^[a-z][a-z0-9_-]{0,63}$/i.test(value) && !/\d{7}/.test(value))
      safe.set(key, value);
  }
  return `${origin}${pathname}${safe.size ? `?${safe}` : ""}`;
}

/** Analytics is optional: missing, blocked or clobbered browser globals must never break the app. */
export function analyticsClient(target: object) {
  const globals = target as { dataLayer?: unknown; gtag?: unknown };
  let queue: unknown[] = [];
  try {
    if (
      Array.isArray(globals.dataLayer) &&
      typeof globals.dataLayer.push === "function"
    )
      queue = globals.dataLayer;
    else globals.dataLayer = queue;
  } catch {
    /* A browser extension may make globals read-only. Keep a local queue. */
  }
  const push = (...items: unknown[]) => {
    try {
      return queue.push(...items);
    } catch {
      return queue.length;
    }
  };
  const enqueue: (...args: unknown[]) => void = function () {
    // gtag commands use an Arguments object, as required by the consent queue.
    // eslint-disable-next-line prefer-rest-params
    push(arguments);
  };
  let gtag = enqueue;
  try {
    const existing = globals.gtag;
    if (typeof existing === "function")
      gtag = (...args: unknown[]) => {
        try {
          existing.apply(target, args);
        } catch {
          enqueue(...args);
        }
      };
    else globals.gtag = enqueue;
  } catch {
    /* Optional tracking must not take down a private workspace. */
  }
  return { dataLayer: { push }, gtag };
}

/** Public container identifier, not a credential. No network requests before consent. */
export const GTM_CONTAINER_ID = "GTM-PZPXTRPH";
export const GTM_CONSENT_BOOT_SCRIPT = `(function(){try{if(!Array.isArray(window.dataLayer))window.dataLayer=[];if(typeof window.gtag!=='function')window.gtag=function(){window.dataLayer.push(arguments);};window.gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});}catch(e){}})();`;
