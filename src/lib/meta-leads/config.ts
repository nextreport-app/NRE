export function leadsEnabled() {
  return process.env.META_LEADS_ENABLED === "true";
}
export const META_LEAD_SCOPES = [
  "ads_read",
  "pages_show_list",
  "pages_read_engagement",
  "leads_retrieval",
] as const;
