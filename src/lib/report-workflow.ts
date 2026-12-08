/** Restrict return links to the reports library or this client's own history. */
export function reportReturnHref(
  raw: string | undefined | null,
  clientId: string,
  fallback = "/reports",
) {
  if (!raw || raw.length > 2000) return fallback;
  try {
    const url = new URL(raw, "https://nextreport.invalid");
    if (
      url.origin !== "https://nextreport.invalid" ||
      !raw.startsWith("/") ||
      raw.startsWith("//")
    )
      return fallback;
    if (
      ![
        "/reports",
        `/clients/${clientId}/reports`,
        `/clients/${clientId}/schedules`,
      ].includes(url.pathname)
    )
      return fallback;
    const next = new URLSearchParams();
    for (const key of [
      "tab",
      "client",
      "task",
      "view",
      "q",
      "page",
      "type",
      "from",
      "to",
      "return",
      "resumeReport",
    ]) {
      const v = url.searchParams.get(key);
      if (v && v.length <= 200) next.set(key, v);
    }
    const parent = url.searchParams.get("back");
    if (
      url.pathname !== "/reports" &&
      parent &&
      /^\/reports(?:\?|$)/.test(parent)
    )
      next.set("back", reportReturnHref(parent, clientId));
    return url.pathname + (next.size ? "?" + next.toString() : "");
  } catch {
    return fallback;
  }
}
export function reportPreviewHref(
  clientId: string,
  reportId: string,
  back: string,
) {
  return `/clients/${encodeURIComponent(clientId)}/reports/${encodeURIComponent(reportId)}/view?back=${encodeURIComponent(back)}`;
}
