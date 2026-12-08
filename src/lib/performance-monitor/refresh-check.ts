import type { OverviewRow } from "../agency-overview";
import type { DueCheck } from "./refresh-queue";

/** A busy response acknowledges another worker, not a completed refresh. */
export async function refreshPortfolioCheck(
  job: DueCheck,
  cancelled: () => boolean,
  read: () => Promise<OverviewRow[]>,
  pause = () => new Promise<void>((resolve) => setTimeout(resolve, 3000)),
) {
  const response = await fetch(
    `/api/clients/${encodeURIComponent(job.id)}/${job.kind}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "check" }),
    },
  );
  const data = await response.json();
  if (response.status !== 429) {
    if (!response.ok || data.snapshot?.error || !data.snapshot)
      throw Error(data.error ?? data.snapshot?.error ?? "Check failed.");
    return;
  }
  const performance = job.kind === "performance-monitor";
  for (let attempt = 0; attempt <= 120 && !cancelled(); attempt++) {
    const row = (await read()).find((c) => c.id === job.id);
    if (!row) throw Error("This account is no longer available.");
    const running = performance
      ? row.performanceRefreshing
      : row.budgetRefreshing;
    if (!running) {
      if (performance ? row.performanceFresh : row.budgetFresh) return;
      const snapshot = performance ? row.performance : row.budget;
      throw Error(
        snapshot?.error ??
          "The latest check did not produce current data. Open the account for details or retry shortly.",
      );
    }
    if (attempt < 120) await pause();
  }
  if (!cancelled())
    throw Error("This account’s check is still running. Try again shortly.");
}
