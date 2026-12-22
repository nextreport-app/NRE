import {
  peekPerformanceSession,
  readPerformanceSession,
} from "./performance-session-cache";
import { openMetaDashboard } from "./performance-monitor/dashboard-entry";
import type { OverviewRow } from "./agency-overview";
import type { PerformancePeriod } from "./performance-navigation";
function calendarDay(timezone = "UTC", at = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(at);
  } catch {
    return at.toISOString().slice(0, 10);
  }
}
export const PERFORMANCE_DATA_EVENT = "nextreport:performance-data";
const jobs = new Map<
  string,
  { pending: boolean; promise: Promise<unknown>; completedAt?: number }
>();
export function runPerformanceJob<T>(
  owner: string,
  key: string,
  run: () => Promise<T>,
  force = false,
  maxAgeMs = Infinity,
): Promise<T> {
  const scoped = JSON.stringify([owner, key]),
    existing = jobs.get(scoped);
  if (
    existing &&
    (existing.pending ||
      (!force && Date.now() - (existing.completedAt ?? 0) < maxAgeMs))
  )
    return existing.promise as Promise<T>;
  const item: {
    pending: boolean;
    completedAt?: number;
    promise: Promise<unknown>;
  } = {
    pending: true,
    promise: Promise.resolve().then(run) as Promise<unknown>,
  };
  jobs.set(scoped, item);
  item.promise = item.promise.then(
    (value) => {
      item.pending = false;
      item.completedAt = Date.now();
      while (jobs.size > 100) {
        const old = [...jobs].find(([, v]) => !v.pending);
        if (!old) break;
        jobs.delete(old[0]);
      }
      if (typeof window !== "undefined")
        window.dispatchEvent(
          new CustomEvent(PERFORMANCE_DATA_EVENT, { detail: { owner, key } }),
        );
      return value;
    },
    (error) => {
      if (jobs.get(scoped) === item) jobs.delete(scoped);
      throw error;
    },
  );
  return item.promise as Promise<T>;
}
export interface RangeView {
  clients: Array<{
    id: string;
    connected?: boolean;
    propertyId?: string | null;
    siteUrl?: string | null;
  }>;
  connected?: boolean;
  snapshots: Array<{
    days: number;
    data?: unknown;
    error?: string | null;
    refreshing?: boolean;
    fresh?: boolean;
    rangeKey?: string;
    rangeStart?: string | null;
    rangeEnd?: string | null;
  }>;
}
export async function loadPerformanceRange(
  owner: string,
  kind: "website" | "search",
  clientId: string,
  period: PerformancePeriod,
  force = false,
) {
  const endpoint = kind === "website" ? "website-overview" : "search-console",
    overview =
      kind === "website" ? "website-overview" : "search-console-overview";
  const url = `/api/${overview}?clientId=${encodeURIComponent(clientId)}`;
  const view = await readPerformanceSession<RangeView>(owner, url),
    client = view.clients.find((c) => c.id === clientId);
  const connected = client?.connected ?? view.connected;
  if (
    !client ||
    !connected ||
    !(kind === "website" ? client.propertyId : client.siteUrl)
  )
    return view;
  const customReplaced =
    period.days === "custom" &&
    view.snapshots.some((s) => s.days === 0) &&
    !view.snapshots.some(
      (s) =>
        s.rangeKey === `${period.start}:${period.end}` ||
        (s.rangeStart === period.start && s.rangeEnd === period.end),
    );
  return runPerformanceJob(
    owner,
    `${kind}:${clientId}:${kind === "website" ? client.propertyId : client.siteUrl}:${JSON.stringify(period)}`,
    async () => {
      const response = await fetch(
        `/api/clients/${encodeURIComponent(clientId)}/${endpoint}`,
        {
          method: "POST",
          signal: AbortSignal.timeout(45000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            period.days === "custom"
              ? { customRange: { startIso: period.start, endIso: period.end } }
              : { days: period.days },
          ),
        },
      );
      const result = await response.json();
      let updated = await readPerformanceSession<RangeView>(owner, url, true);
      const entry = () =>
        updated.snapshots.find((s) =>
          period.days === "custom"
            ? s.rangeKey === `${period.start}:${period.end}` ||
              (s.rangeStart === period.start && s.rangeEnd === period.end)
            : s.days === period.days,
        );
      if (!response.ok) {
        if (response.status !== 429 || !entry()?.refreshing)
          throw Error(result.error ?? "Performance could not load.");
        for (let attempt = 0; attempt < 120 && entry()?.refreshing; attempt++) {
          await new Promise((r) => setTimeout(r, 3000));
          updated = await readPerformanceSession<RangeView>(owner, url, true);
        }
        if (entry()?.error || entry()?.refreshing || !entry()?.data)
          throw Error(
            entry()?.error ??
              "The update is still running. Try Update again shortly.",
          );
      }
      if (entry()?.error) throw Error(entry()!.error!);
      return updated;
    },
    force || customReplaced,
    period.days === 30 ? Infinity : 60 * 60 * 1000,
  );
}
export async function loadMetaRange(
  owner: string,
  clientId: string,
  period: PerformancePeriod,
  force = false,
  background = false,
) {
  const read = async (refresh = false) =>
    (
      await readPerformanceSession<{ clients: OverviewRow[] }>(
        owner,
        "/api/agency-overview",
        refresh,
      )
    ).clients;
  const rows = await read(),
    client = rows.find((c) => c.id === clientId),
    mismatch =
      client &&
      (period.days === "custom"
        ? client.comparison.customStart !== period.start ||
          client.comparison.customEnd !== period.end
        : client.comparison.days !== period.days ||
          !!client.comparison.customStart);
  await runPerformanceJob(
    owner,
    `meta:${clientId}:${JSON.stringify(period)}`,
    () => openMetaDashboard(clientId, period, read, true),
    force || (!background && !!mismatch),
    period.days === 7 ? Infinity : 60 * 60 * 1000,
  );
  return read();
}
export function invalidatePerformanceJobs(owner: string) {
  for (const key of jobs.keys())
    if (JSON.parse(key)[0] === owner) jobs.delete(key);
}
export async function loadMetaBudget(owner: string, clientId: string) {
  const url = `/api/clients/${encodeURIComponent(clientId)}/budget-monitor`;
  const view = await readPerformanceSession<{
    linked: boolean;
    approvedBudget: number | null;
    timezone: string;
    snapshot?: { checkedAt: string; error?: string; month: string };
    refreshing?: boolean;
  }>(owner, url);
  if (!view.linked) return view;
  const month = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    timeZone: view.timezone,
  }).format(new Date());
  return runPerformanceJob(
    owner,
    `budget:${clientId}:${view.approvedBudget}:${month}`,
    async () => {
      if (
        view.snapshot &&
        !view.snapshot.error &&
        calendarDay(view.timezone, new Date(view.snapshot.checkedAt)) ===
          calendarDay(view.timezone) &&
        Date.now() - Date.parse(view.snapshot.checkedAt) < 5 * 60000
      )
        return view;
      const response = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(45000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check" }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 429) {
          let updated = await readPerformanceSession<typeof view>(
            owner,
            url,
            true,
          );
          for (
            let attempt = 0;
            attempt < 120 && updated.refreshing;
            attempt++
          ) {
            await new Promise((resolve) => setTimeout(resolve, 3000));
            updated = await readPerformanceSession<typeof view>(
              owner,
              url,
              true,
            );
          }
          if (
            updated.refreshing ||
            updated.snapshot?.error ||
            !updated.snapshot
          )
            throw Error(
              updated.snapshot?.error ??
                "Budget sync is not complete. Try Update again shortly.",
            );
          return updated;
        }
        throw Error(data.error ?? "Budget could not sync.");
      }
      if (data.snapshot?.error) throw Error(data.snapshot.error);
      return readPerformanceSession(owner, url, true);
    },
    false,
    60 * 60 * 1000,
  );
}

export function performanceRangeReady(
  owner: string,
  kind: "website" | "search",
  clientId: string,
  period: PerformancePeriod,
) {
  const overview =
    kind === "website" ? "website-overview" : "search-console-overview";
  const view = peekPerformanceSession<RangeView>(
      owner,
      `/api/${overview}?clientId=${encodeURIComponent(clientId)}`,
    ),
    client = view?.clients.find((c) => c.id === clientId);
  const key = `${kind}:${clientId}:${kind === "website" ? client?.propertyId : client?.siteUrl}:${JSON.stringify(period)}`;
  const job = jobs.get(JSON.stringify([owner, key]));
  const entry = view?.snapshots.find((s) =>
    period.days === "custom"
      ? s.rangeKey === `${period.start}:${period.end}` ||
        (s.rangeStart === period.start && s.rangeEnd === period.end)
      : s.days === period.days,
  );
  return (
    !!job &&
    !job.pending &&
    Date.now() - (job.completedAt ?? 0) < 60 * 60 * 1000 &&
    !!entry?.data &&
    entry.fresh !== false &&
    !entry.error &&
    !entry.refreshing
  );
}
