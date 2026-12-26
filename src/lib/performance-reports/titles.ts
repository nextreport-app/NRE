// Keep private names, addresses and property identifiers out of browser tabs.
export function performanceTitle(platform?: string | null) {
  if (platform === "UNIFIED") return "Unified monthly client report";
  if (platform === "GA4") return "Google Analytics 4 report";
  if (platform === "SEARCH_CONSOLE") return "Search Console report";
  return "Performance report";
}
