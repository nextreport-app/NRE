import type { OverviewRow } from "@/lib/agency-overview";

export async function loadMetaOverview(): Promise<OverviewRow[]> {
  const response = await fetch("/api/agency-overview", { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw Error(data.error ?? "Overview could not load.");
  return data.clients;
}

/** The portfolio is read-only. A selected dashboard starts with its explicit range, or seven days. */
export async function openMetaDashboard(
  clientId?: string,
  period: { days: 7 | 30 } | { days: "custom"; start: string; end: string } = {
    days: 7,
  },
  read: (force?: boolean) => Promise<OverviewRow[]> = loadMetaOverview,
  refreshExisting = true,
): Promise<OverviewRow[]> {
  let rows = await read();
  const client = rows.find((c) => c.id === clientId);
  if (!client?.linked || !client.performanceEnabled) return rows;
  const matches =
    period.days === "custom"
      ? client.comparison.customStart === period.start &&
        client.comparison.customEnd === period.end
      : client.comparison.days === period.days &&
        !client.comparison.customStart;
  if (!matches) {
    const response = await fetch(
      `/api/clients/${encodeURIComponent(client.id)}/performance-monitor`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "comparison",
          days: period.days === "custom" ? 7 : period.days,
          ...(period.days === "custom"
            ? { customStart: period.start, customEnd: period.end }
            : {}),
        }),
      },
    );
    if (!response.ok) throw Error("Could not set the performance dates.");
  }
  if (!matches || refreshExisting) {
    const response = await fetch(
      `/api/clients/${encodeURIComponent(client.id)}/performance-monitor`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check" }),
      },
    );
    const result = await response.json();
    if (response.status === 429) {
      rows = await read(true);
      let current = rows.find((c) => c.id === clientId);
      for (
        let attempt = 0;
        attempt < 120 && current?.performanceRefreshing;
        attempt++
      ) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        rows = await read(true);
        current = rows.find((c) => c.id === clientId);
      }
      const matching =
        current &&
        (period.days === "custom"
          ? current.comparison.customStart === period.start &&
            current.comparison.customEnd === period.end
          : current.comparison.days === period.days &&
            !current.comparison.customStart);
      if (
        !current?.performanceFresh ||
        current.performanceRefreshing ||
        !matching
      )
        throw Error(
          current?.performance?.error ??
            "The account update is not complete. Try Update again shortly.",
        );
      return rows;
    }
    if (!response.ok || result.snapshot?.error)
      throw Error(
        result.error ?? result.snapshot?.error ?? "Performance could not load.",
      );
    rows = await read(true);
  }
  return rows;
}
