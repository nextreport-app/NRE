export const performanceDestinations = [
  {
    key: "social",
    href: "/performance/social",
    label: "Social Stats",
    description: "Facebook and Instagram",
  },
  {
    key: "meta",
    href: "/performance/meta-ads",
    label: "Meta Ads Metrics",
    description: "Paid campaign performance",
  },
  {
    key: "website",
    href: "/performance/google-analytics",
    label: "Website Traffic (GA4)",
    description: "Visitors and conversions · GA4",
  },
  {
    key: "seo",
    href: "/performance/search-console",
    label: "Google Search Console",
    description: "Search visibility and clicks",
  },
  {
    key: "revenue",
    href: "/performance/revenue",
    label: "Leads & revenue",
    description: "CRM outcomes by campaign",
  },
] as const;
/** Website analytics and organic search are independent of the ad-platform rollout. */
export const activePerformanceDestinations = performanceDestinations;
export type PerformancePeriod =
  { days: 7 | 30 } | { days: "custom"; start: string; end: string };
const validDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
export function defaultPerformanceDays(path:string):7|30 {return path.endsWith("/meta-ads")?7:30;}
export function readPerformancePeriod(
  search: string,
): PerformancePeriod | null {
  const p = new URLSearchParams(search),
    days = p.get("period");
  if (days === "7" || days === "30") return { days: Number(days) as 7 | 30 };
  const start = p.get("start") ?? "",
    end = p.get("end") ?? "";
  if (
    days === "custom" &&
    validDate(start) &&
    validDate(end) &&
    start <= end &&
    Date.parse(end) - Date.parse(start) < 366 * 86400000
  )
    return { days: "custom", start, end };
  return null;
}
export function performanceHref(path: string, search = "", clientId?: string) {
  const p = new URLSearchParams(search),
    next = new URLSearchParams();
  const client = clientId ?? p.get("client") ?? p.get("contextClient");
  if (client) next.set("client", client);
  // Revenue has its own saved acquisition window and outcome lag.
  const period = path === "/performance/revenue" ? null : readPerformancePeriod(search);
  if (period && period.days !== defaultPerformanceDays(path)) {
    next.set("period", String(period.days));
    if (period.days === "custom") {
      next.set("start", period.start);
      next.set("end", period.end);
    }
  }
  return path + (next.size ? "?" + next.toString() : "");
}
export function safePerformanceHref(raw: string | null) {
  if (!raw) return null;
  const [path, search = ""] = raw.split("?");
  return activePerformanceDestinations.some((d) => d.href === path)
    ? performanceHref(path, search)
    : null;
}
