import type {
  MetaInsightAction,
  MetaInsightRow,
  MetaAnalysisKind,
  MetaCreativeDetails,
} from "../meta-api";
import type { CampaignPerformance, PerformanceFacts } from "./facts";
import type { DrilldownEntity } from "./drilldown";
import { campaignComparisonMetrics } from "./dashboard-metrics";
import { META_OBJECTIVE_SPECS } from "../nre/meta-objective-dictionary";
export interface AnalysisMetric {
  key: string;
  family: string;
  label: string;
  unit?: "money" | "percent" | "multiple";
  goal?: string;
  goals?: string[];
}
export interface AnalysisPoint {
  date: string;
  values: Record<string, number | null>;
}
export interface AnalysisBucket {
  id: string;
  platform: string;
  placement: string;
  current: Record<string, number | null>;
  previous: Record<string, number | null>;
  spendShare: number;
}
export interface AnalysisCreative {
  campaignId?: string;
  entity: DrilldownEntity;
  campaignName: string;
  details: MetaCreativeDetails | null;
}
export interface AnalysisResponse {
  kind: MetaAnalysisKind;
  sourceCheckedAt: string;
  fetchedAt: string;
  periodA: PerformanceFacts["periodA"];
  periodB: PerformanceFacts["periodB"];
  metrics: AnalysisMetric[];
  current?: AnalysisPoint[];
  previous?: AnalysisPoint[];
  buckets?: AnalysisBucket[];
  platforms?: AnalysisBucket[];
  creatives?: AnalysisCreative[];
  page?: number;
  pages?: number;
  total?: number;
  stories?: import("./insight-stories").InsightStory[];
  warnings: string[];
}
export const finiteCount = (value: unknown): number | null =>
  (typeof value === "number" || typeof value === "string") &&
  String(value).trim() !== "" &&
  Number.isFinite(Number(value)) &&
  Number(value) >= 0
    ? Number(value)
    : null;
export function analysisCatalog(
  campaigns: CampaignPerformance[],
): AnalysisMetric[] {
  const common: AnalysisMetric[] = [
    { key: "spend", family: "spend", label: "Amount spent", unit: "money" },
    { key: "impressions", family: "impressions", label: "Impressions" },
    { key: "link_clicks", family: "link_clicks", label: "Link clicks" },
    {
      key: "cpc_link",
      family: "cpc_link",
      label: "CPC (link click)",
      unit: "money",
    },
    { key: "cpm", family: "cpm", label: "CPM", unit: "money" },
    { key: "ctr", family: "ctr", label: "CTR (all)", unit: "percent" },
  ];
  for (const goal of new Set(campaigns.map((row) => row.objective))) {
    if (goal === "RESULTS" || goal === "REACH") continue;
    const title = (text: string) =>
      text
        .toLowerCase()
        .replace(/\b\w/g, (letter) => letter.toUpperCase())
        .replace(/\b(cpc|cpm|ctr|roas)\b/gi, (word) => word.toUpperCase());
    common.push(
      { key: `results:${goal}`, family: "results", label: title(goal), goal },
      {
        key: `cpr:${goal}`,
        family: "cpr",
        label: title(
          campaigns.find((row) => row.objective === goal)!.costLabel,
        ),
        unit: "money",
        goal,
      },
    );
    if (goal === "PURCHASES")
      common.push({
        key: `roas:${goal}`,
        family: "roas",
        label: "Purchase ROAS",
        unit: "multiple",
        goal,
      });
  }
  const secondary: [string, string, AnalysisMetric["unit"]][] = [
    ["landing_page_views", "Landing page views", undefined],
    ["cost_per_landing_page_view", "Cost per landing page view", "money"],
    ["conversions_add_to_cart", "Add to cart", undefined],
    ["conversions_checkout", "Initiate checkout", undefined],
    ["purchase_value", "Purchases conversion value", "money"],
  ];
  for (const [key, label, unit] of secondary) {
    const goals = [
      ...new Set(
        campaigns
          .filter((campaign) =>
            campaignComparisonMetrics(campaign).some(
              (metric) => metric.key === key,
            ),
          )
          .map((campaign) => campaign.objective),
      ),
    ];
    if (goals.length) common.push({ key, family: key, label, unit, goals });
  }
  return common;
}
/** Equivalent action aliases are never summed; conflicting evidence stays unavailable. */
function actionCount(
  entries: MetaInsightAction[] | undefined,
  types: string[],
) {
  const observed = types.flatMap((type) =>
    (entries ?? []).filter((row) => row.action_type === type),
  );
  if (
    !observed.length ||
    new Set(observed.map((row) => row.action_type)).size !== observed.length
  )
    return null;
  const values = observed.map((row) => finiteCount(row.value));
  return values.some((value) => value === null) || new Set(values).size !== 1
    ? null
    : values[0];
}
function resultTypes(goal: string): string[] {
  const spec = META_OBJECTIVE_SPECS.find((row) => row.resultLabel === goal);
  return spec
    ? [
        ...new Set(
          spec.aliases.filter(
            (alias) =>
              alias.includes(".") ||
              alias.includes("_") ||
              ["purchase", "lead", "like", "post_engagement"].includes(alias),
          ),
        ),
      ]
    : [];
}
function resultCount(
  row: MetaInsightRow,
  goal: string,
  primaryAction?: string | null,
) {
  if (goal === "LINK CLICKS")
    return (
      finiteCount(row.inline_link_clicks) ??
      actionCount(row.actions, ["link_click"])
    );
  if (goal === "IMPRESSIONS") return finiteCount(row.impressions);
  const video =
    primaryAction === "video_thruplay_watched_actions" || goal === "THRUPLAYS"
      ? row.video_thruplay_watched_actions
      : primaryAction === "video_continuous_2_sec_watched_actions" ||
          goal === "2-SECOND VIDEO VIEWS"
        ? row.video_continuous_2_sec_watched_actions
        : undefined;
  if (
    primaryAction === "video_thruplay_watched_actions" ||
    primaryAction === "video_continuous_2_sec_watched_actions" ||
    goal === "THRUPLAYS" ||
    goal === "2-SECOND VIDEO VIEWS"
  )
    return video?.length === 1 ? finiteCount(video[0].value) : null;
  if (primaryAction) return placementCount(row, primaryAction);
  return actionCount(
    [...(row.actions ?? []), ...(row.conversions ?? [])],
    resultTypes(goal),
  );
}
export function analysisValues(
  rows: MetaInsightRow[],
  campaigns: Map<string, CampaignPerformance>,
  catalog: AnalysisMetric[],
  previous = false,
  resultActions?: Map<string, string>,
): Record<string, number | null> {
  const sum = (
    items: MetaInsightRow[],
    get: (row: MetaInsightRow) => number | null,
  ) => {
    if (!items.length) return null;
    const values = items.map(get);
    return values.some((value) => value === null)
      ? null
      : values.reduce<number>((total, value) => total + (value ?? 0), 0);
  };
  const actionFor = (row: MetaInsightRow) =>
    campaigns.get(row.campaign_id!)?.resultAction ??
    resultActions?.get(row.campaign_id!);
  const counts = (row: MetaInsightRow, goal: string) =>
    resultCount(row, goal, actionFor(row));
  const valuesFor = (row: MetaInsightRow, goal: string) =>
    actionCount(
      row.action_values,
      actionFor(row) ? [actionFor(row)!] : resultTypes(goal),
    );
  const result: Record<string, number | null> = {};
  for (const metric of catalog) {
    const goals = metric.goal ? [metric.goal] : metric.goals;
    const scoped = goals
      ? rows.filter((row) =>
          goals.includes(campaigns.get(row.campaign_id!)?.objective ?? ""),
        )
      : rows;
    if (
      previous &&
      metric.goal &&
      scoped.some((row) => !campaigns.get(row.campaign_id!)?.comparableResults)
    ) {
      result[metric.key] = null;
      continue;
    }
    const spend = sum(scoped, (row) => finiteCount(row.spend)),
      impressions = sum(scoped, (row) => finiteCount(row.impressions)),
      clicks = sum(scoped, (row) => finiteCount(row.clicks)),
      links = sum(
        scoped,
        (row) =>
          finiteCount(row.inline_link_clicks) ??
          actionCount(row.actions, ["link_click"]),
      );
    const ratio = (a: number | null, b: number | null, factor = 1) =>
      a != null && b != null && b > 0 ? (a / b) * factor : null;
    result[metric.key] =
      metric.family === "spend"
        ? spend
        : metric.family === "impressions"
          ? impressions
          : metric.family === "link_clicks"
            ? links
            : metric.family === "cpc_link"
              ? ratio(spend, links)
              : metric.family === "cpm"
                ? ratio(spend, impressions, 1000)
                : metric.family === "ctr"
                  ? ratio(clicks, impressions, 100)
                  : metric.family === "landing_page_views"
                    ? sum(scoped, (row) =>
                        actionCount(row.actions, ["landing_page_view"]),
                      )
                    : metric.family === "cost_per_landing_page_view"
                      ? ratio(
                          spend,
                          sum(scoped, (row) =>
                            actionCount(row.actions, ["landing_page_view"]),
                          ),
                        )
                      : metric.family === "conversions_add_to_cart"
                        ? sum(scoped, (row) =>
                            actionCount(row.actions, [
                              "omni_add_to_cart",
                              "add_to_cart",
                              "offsite_conversion.fb_pixel_add_to_cart",
                            ]),
                          )
                        : metric.family === "conversions_checkout"
                          ? sum(scoped, (row) =>
                              actionCount(row.actions, [
                                "omni_initiated_checkout",
                                "initiate_checkout",
                                "offsite_conversion.fb_pixel_initiate_checkout",
                              ]),
                            )
                          : metric.family === "purchase_value"
                            ? sum(scoped, (row) => valuesFor(row, "PURCHASES"))
                            : metric.family === "results"
                              ? sum(scoped, (row) => counts(row, metric.goal!))
                              : metric.family === "cpr"
                                ? ratio(
                                    spend,
                                    sum(scoped, (row) =>
                                      counts(row, metric.goal!),
                                    ),
                                    /1[,.]?000|1k|cpm/i.test(metric.label)
                                      ? 1000
                                      : 1,
                                  )
                                : metric.family === "roas"
                                  ? ratio(
                                      sum(scoped, (row) =>
                                        valuesFor(row, metric.goal!),
                                      ),
                                      spend,
                                    )
                                  : null;
  }
  return result;
}
export function validateAnalysisRows(
  rows: MetaInsightRow[],
  kind: MetaAnalysisKind | "platforms" | "totals",
  period: PerformanceFacts["periodA"],
  campaigns: Set<string>,
) {
  const seen = new Set<string>(),
    parents = new Map<string, string>();
  for (const row of rows) {
    const daily = kind === "trends",
      start = row.date_start ?? "",
      end = row.date_stop ?? "";
    const platform = row.publisher_platform,
      placement = row.platform_position;
    const id = kind === "creatives" ? row.ad_id : row.campaign_id;
    if (
      typeof row.campaign_id !== "string" ||
      !campaigns.has(row.campaign_id) ||
      typeof id !== "string" ||
      !/^\d+$/.test(id) ||
      typeof start !== "string" ||
      typeof end !== "string" ||
      finiteCount(row.spend) === null ||
      finiteCount(row.impressions) === null ||
      (daily
        ? start !== end ||
          start < period.startIso ||
          start > period.endIso ||
          !/^\d{4}-\d{2}-\d{2}$/.test(start)
        : start !== period.startIso || end !== period.endIso) ||
      ((kind === "placements" || kind === "platforms") &&
        (typeof platform !== "string" ||
          !platform ||
          (kind === "placements" &&
            (typeof placement !== "string" || !placement)) ||
          platform.length > 100 ||
          (typeof placement === "string" && placement.length > 100))) ||
      (kind === "creatives" &&
        (typeof row.adset_id !== "string" || !/^\d+$/.test(row.adset_id)))
    )
      throw Error(
        "Meta returned incomplete or out-of-scope analysis rows. Refresh and retry.",
      );
    if (
      daily &&
      new Date(`${start}T12:00:00Z`).toISOString().slice(0, 10) !== start
    )
      throw Error("Invalid daily date.");
    if (kind === "creatives") {
      const parent = parents.get(row.adset_id!);
      if (parent && parent !== row.campaign_id)
        throw Error("Conflicting ad-set ancestry.");
      parents.set(row.adset_id!, row.campaign_id);
    }
    const key = JSON.stringify([id, start, platform, placement]);
    if (seen.has(key))
      throw Error("Meta returned duplicate analysis rows. Retry this section.");
    seen.add(key);
  }
}
export function dailyAnalysis(
  rows: MetaInsightRow[],
  period: PerformanceFacts["periodA"],
  campaigns: Map<string, CampaignPerformance>,
  catalog: AnalysisMetric[],
  previous = false,
): AnalysisPoint[] {
  const resultActions = placementResultActions(rows, [], campaigns, false);
  const days =
    Math.round(
      (Date.parse(period.endIso) - Date.parse(period.startIso)) / 86400000,
    ) + 1;
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(
      Date.parse(`${period.startIso}T12:00:00Z`) + index * 86400000,
    )
      .toISOString()
      .slice(0, 10);
    return {
      date,
      values: analysisValues(
        rows.filter((row) => row.date_start === date),
        campaigns,
        catalog,
        previous,
        previous ? undefined : resultActions,
      ),
    };
  });
}
/** Refresh result baselines from the same live native window; never match new ranges to old snapshots. */
export function liveAnalysisCampaigns(
  rows: MetaInsightRow[],
  campaigns: Map<string, CampaignPerformance>,
): Map<string, CampaignPerformance> {
  return new Map(
    [...campaigns].map(([id, campaign]) => {
      const row = rows.find((row) => row.campaign_id === id);
      return [
        id,
        {
          ...campaign,
          current: {
            ...campaign.current,
            results: row
              ? resultCount(row, campaign.objective, campaign.resultAction)
              : null,
          },
        },
      ];
    }),
  );
}
/** A known result event may be absent from a returned sparse action list; missing lists stay unknown. */
function placementCount(row: MetaInsightRow, action: string): number | null {
  const channel = row.actions?.some((value) => value.action_type === action)
    ? row.actions
    : row.conversions?.some((value) => value.action_type === action)
      ? row.conversions
      : row.actions;
  if (!Array.isArray(channel)) return null;
  const entries = channel.filter((value) => value.action_type === action);
  if (!entries.length) return 0;
  return actionCount(entries, [action]);
}
/** Use recorded provenance or reconcile against live same-window totals; never add aliases. */
function placementResultActions(
  a: MetaInsightRow[],
  b: MetaInsightRow[],
  campaigns: Map<string, CampaignPerformance>,
  comparePrevious = true,
): Map<string, string> {
  const result = new Map<string, string>();
  for (const [id, campaign] of campaigns) {
    if (campaign.resultAction) {
      result.set(id, campaign.resultAction);
      continue;
    }
    if (campaign.current.results == null) continue;
    const current = a.filter((row) => row.campaign_id === id),
      previous = b.filter((row) => row.campaign_id === id);
    if (!current.length) continue;
    const matching = resultTypes(campaign.objective).filter((action) => {
      const total = (rows: MetaInsightRow[]) => {
        const values = rows.map((row) => placementCount(row, action));
        return values.some((value) => value == null)
          ? null
          : values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
      };
      const now = total(current),
        before = total(previous);
      return (
        now != null &&
        Math.abs(now - campaign.current.results!) < 1e-6 &&
        (!comparePrevious ||
          !campaign.comparableResults ||
          campaign.previous.results == null ||
          (before != null &&
            Math.abs(before - campaign.previous.results) < 1e-6))
      );
    });
    if (!matching.length) continue;
    // Equal campaign totals with different distributions cannot identify the correct breakdown.
    const signature = (action: string) =>
      JSON.stringify(
        [...current, ...previous].map((row) => placementCount(row, action)),
      );
    if (new Set(matching.map(signature)).size === 1)
      result.set(id, matching[0]);
  }
  return result;
}
export function placementAnalysis(
  a: MetaInsightRow[],
  b: MetaInsightRow[],
  campaigns: Map<string, CampaignPerformance>,
  catalog: AnalysisMetric[],
  platformOnly = false,
  selectedPeriodOnly = false,
): AnalysisBucket[] {
  const resultActions = placementResultActions(
    a,
    b,
    campaigns,
    !selectedPeriodOnly,
  );
  const key = (row: MetaInsightRow) =>
      JSON.stringify([
        row.publisher_platform,
        platformOnly ? "All placements" : row.platform_position,
      ]),
    keys = new Set([...a, ...b].map(key)),
    spend = a.reduce((total, row) => total + Number(row.spend), 0);
  return [...keys]
    .map((id) => {
      const current = a.filter((row) => key(row) === id),
        previous = b.filter((row) => key(row) === id),
        row = current[0] ?? previous[0];
      return {
        id,
        platform: row.publisher_platform!,
        placement: platformOnly ? "All placements" : row.platform_position!,
        current: analysisValues(
          current,
          campaigns,
          catalog,
          false,
          resultActions,
        ),
        previous: analysisValues(
          previous,
          campaigns,
          catalog,
          true,
          resultActions,
        ),
        spendShare:
          spend > 0
            ? (current.reduce((total, row) => total + Number(row.spend), 0) /
                spend) *
              100
            : 0,
      };
    })
    .filter((row) => row.current.spend !== null && row.current.spend > 0)
    .sort((x, y) => (y.current.spend ?? 0) - (x.current.spend ?? 0));
}
