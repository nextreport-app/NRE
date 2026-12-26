import { clientDateFormatter } from "./client-date-format";

export type ClientConnectionState = "connected" | "reconnect" | "not-linked";
export function clientPerformanceHref(client: {
  id: string;
  metaConnection?: ClientConnectionState;
  ga4Connection?: ClientConnectionState;
  gscConnection?: ClientConnectionState;
  hasGa4Property?: boolean;
}, token = client.id) {
  const linked = (state?: ClientConnectionState) => !!state && state !== "not-linked";
  const source = linked(client.metaConnection) ? "meta-ads"
    : linked(client.ga4Connection) || client.hasGa4Property ? "google-analytics"
    : linked(client.gscConnection) ? "search-console" : "meta-ads";
  return `/performance/${source}?client=${encodeURIComponent(token)}`;
}
/** Saved setup state only; never implies a live API health check. */
export function clientConnectionState(linked: boolean, authorized: boolean): ClientConnectionState {
  return !linked ? "not-linked" : authorized ? "connected" : "reconnect";
}
export function clientActivityDate(iso: string, timezone: string, includeTime = false): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "Unavailable";
  const options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric", ...(includeTime ? { hour: "numeric", minute: "2-digit" } : {}) };
  try { return clientDateFormatter("en-US", { ...options, timeZone: timezone }).format(date); }
  catch { return clientDateFormatter("en-US", { ...options, timeZone: "UTC" }).format(date); }
}
