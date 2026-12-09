import { forEachConcurrent } from "./for-each-concurrent";
import type { OverviewRow } from "./agency-overview";
import type { AnalysisResponse } from "./performance-monitor/analysis";
import {
  checkedAnalysisResponse,
  ComparisonChangedError,
} from "./performance-monitor/analysis-response";
import { insightPreset } from "./performance-monitor/insight-periods";
import {
  customizationSchema,
  defaultCustomization,
  reconcileCustomization,
} from "./performance-monitor/customization";
import {
  readPerformanceSession,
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
export async function prepareMetaSections(
  owner: string,
  clientId: string,
  rows: OverviewRow[],
) {
  const client = rows.find((c) => c.id === clientId);
  if (!client?.performanceFresh || !client.performance?.facts) return;
  const checkedAt = client.performance.checkedAt;
  const preferences = await readPerformanceSession<{ customization?: unknown }>(
    owner,
    `/api/clients/${encodeURIComponent(clientId)}/dashboard-customization`,
  );
  const parsed = customizationSchema.safeParse(preferences.customization),
    selection = reconcileCustomization(
      parsed.success ? parsed.data : defaultCustomization(),
      client.performance.facts,
    );
  const campaignIds = selection.filters.campaignIds;
  if (campaignIds?.length === 0) return;
  const dateRange = insightPreset(client.timezone, 7);
  const groups = new Map<
    string,
    {
      campaignId: string;
      level: "adset" | "ad";
      adsetId?: string;
      entityIds: string[];
    }
  >();
  for (const [level, items] of [
    ["adset", selection.adsets],
    ["ad", selection.ads],
  ] as const)
    for (const item of items) {
      const adsetId = "adsetId" in item ? item.adsetId : undefined,
        key = `${level}:${item.campaignId}:${adsetId ?? ""}`;
      let group = groups.get(key);
      if (!group) {
        group = {
          campaignId: item.campaignId,
          level,
          ...(adsetId ? { adsetId } : {}),
          entityIds: [],
        };
        groups.set(key, group);
      }
      group.entityIds.push(item.id);
    }
  const selectedWork = forEachConcurrent(
    [...groups.values()],
    2,
    async (group) => {
      await loadMetaDrilldown(owner, clientId, {
        ...group,
        checkedAt,
        selectedPeriodOnly: true,
      }).catch(() => {});
    },
  );
  await Promise.allSettled([
    selectedWork,
    ...(["trends", "placements", "creatives"] as const).map((kind) =>
      loadMetaAnalysis(
        owner,
        clientId,
        JSON.stringify({
          kind,
          campaignIds,
          checkedAt,
          selectedPeriodOnly: true,
          dateRange,
          ...(kind === "creatives" ? { page: 0 } : {}),
        }),
      ),
    ),
  ]);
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
