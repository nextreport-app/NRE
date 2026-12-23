import type { AnalysisResponse } from "./performance-monitor/analysis";
import {
  checkedAnalysisResponse,
  ComparisonChangedError,
} from "./performance-monitor/analysis-response";
import {
  peekPerformanceValue,
  storePerformanceValue,
} from "./performance-session-cache";
import { runPerformanceJob } from "./performance-jobs";

/** Shared owner/source/range cache. Collapsing or unmounting a section does not cancel shared work. */
export function loadMetaAnalysis(
  owner: string,
  clientId: string,
  body: string,
  force = false,
): Promise<AnalysisResponse> {
  const key = `insights:${clientId}:${body}`,
    cached = peekPerformanceValue<AnalysisResponse>(owner, key);
  if (cached && !force) return Promise.resolve(cached);
  return runPerformanceJob(
    owner,
    key,
    async () => {
      const response = await fetch(
        `/api/clients/${encodeURIComponent(clientId)}/performance-insights`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        },
      );
      const value = await response.json();
      if (response.status === 409)
        throw new ComparisonChangedError(
          "The dashboard comparison changed. Update it and retry this section.",
        );
      if (!response.ok)
        throw Error(value.error ?? "This analysis could not load.");
      const input = JSON.parse(body),
        result = checkedAnalysisResponse(value, {
          kind: input.kind,
          checkedAt: input.checkedAt,
          range: input.dateRange,
        });
      storePerformanceValue(owner, key, result);
      return result;
    },
    force,
  );
}
export function loadMetaDrilldown(
  owner: string,
  clientId: string,
  body: Record<string, unknown>,
) {
  const key = `drilldown:${clientId}:${JSON.stringify(Object.fromEntries(Object.entries(body).sort(([a], [b]) => a.localeCompare(b))))}`;
  return runPerformanceJob(owner, key, async () => {
    const response = await fetch(
      `/api/clients/${encodeURIComponent(clientId)}/performance-drilldown`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    const result = await response.json();
    if (!response.ok)
      throw Error(result.error ?? "Selected data could not load.");
    if (
      result.sourceCheckedAt !== body.checkedAt ||
      result.campaignId !== body.campaignId ||
      result.level !== body.level ||
      !Array.isArray(result.entities)
    )
      throw Error("The comparison changed. Update and try again.");
    if(body.adsetId&&result.adsetId!==body.adsetId)throw Error("The ad-set selection changed. Update and try again.");
    const ids=Array.isArray(body.entityIds)?body.entityIds:[];
    if(new Set(result.entities.map((row:{id:string})=>row.id)).size!==result.entities.length||result.entities.some((row:{id:string})=>!ids.includes(row.id)))throw Error("Selected data could not be confirmed. Update and try again.");
    return result as import("./performance-monitor/drilldown").DrilldownResponse;
  });
}
