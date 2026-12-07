export function leadsEnabled() {
  return process.env.META_LEADS_ENABLED === "true";
}
// Meta Retrieving Leads guide (updated May 21, 2026): full lead/ad data
// requires both management scopes even though our integration only reads data.
// Keep ads_read so renewing lead access also preserves existing reporting.
export const META_LEAD_SCOPES = [
  "ads_read",
  "ads_management",
  "pages_manage_ads",
  "pages_show_list",
  "pages_read_engagement",
  "leads_retrieval",
] as const;
