export function leadsEnabled() {
  return process.env.META_LEADS_ENABLED === "true";
}
// Meta Retrieving Leads guide (updated May 21, 2026): full lead/ad data
// requires both management scopes even though our integration only reads data.
// Meta Support additionally confirmed business_management as a prerequisite.
// Ads Management Standard Access is an app-level feature, not an OAuth scope.
// Keep ads_read so renewing lead access also preserves existing reporting.
export const META_LEAD_SCOPES = [
  "ads_read",
  "ads_management",
  "business_management",
  "pages_manage_ads",
  "pages_show_list",
  "pages_read_engagement",
  "leads_retrieval",
] as const;
