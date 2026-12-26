// Only these coarse categories can cross the measurement boundary. Never pass
// a pathname, query value, dashboard label or performance entry to the sink.
export const pages = {
  pricing: "Pricing",
  ga4: "GA4 dashboard",
  portfolio: "GA4 client list",
  home: "Homepage",
  clients: "My Clients",
  meta: "Meta Ads",
  search: "Search Console",
  reports: "Reports",
} as const;
export type Page = keyof typeof pages;
export type Device = "mobile" | "desktop";

// A manual smoke test can be kept out of the visitor distribution without
// changing anyone's analytics choice or remembering anything in the browser.
export function isPerformanceCheck(url: URL) {
  return url.searchParams.get("speedCheck") === "1";
}

export function pageGroup(url: URL): Page | null {
  switch (url.pathname) {
    case "/pricing": return "pricing";
    case "/performance/google-analytics":
      return url.searchParams.has("client") || url.searchParams.has("contextClient") ? "ga4" : "portfolio";
    case "/": return "home";
    case "/clients": return "clients";
    case "/performance/meta-ads": return "meta";
    case "/performance/search-console": return "search";
    case "/reports": return "reports";
    default: return null;
  }
}

export const browserMetrics = ["TTFB", "FCP", "LCP", "INP", "CLS", "load", "transition", "blocking", "tasks", "ready", "readySPA"] as const;
export type BrowserMetric = typeof browserMetrics[number];
export type Readings = Partial<Record<BrowserMetric, number>>;
export type Sample = { page: Page; device: Device; check: boolean; readings: Readings };
