import type { OverviewRow } from "@/lib/agency-overview";

export async function loadMetaOverview(): Promise<OverviewRow[]> {
  const response = await fetch("/api/agency-overview", { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw Error(data.error ?? "Overview could not load.");
  return data.clients;
}

/** Opening the dashboard preserves the saved range; new clients default to 30 days. */
export async function openMetaDashboard(): Promise<OverviewRow[]> {
  return loadMetaOverview();
}
