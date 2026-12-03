import type { CampaignPerformance, PeriodMetrics } from "./facts";
import type {
  AnalysisCreative,
  AnalysisMetric,
  AnalysisPoint,
} from "./analysis";
export interface InsightStory {
  title: string;
  text: string;
}
export interface StoryEntity {
  id: string;
  name: string;
  goal: string;
  definition?: string | null;
  metrics: Pick<
    PeriodMetrics,
    "spend" | "results" | "cpr" | "roas" | "purchaseValue" | "roasSpend"
  >;
}
const valid = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0;
const number = (n: number) =>
  new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(n);
const money = (n: number, currency: string) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: n > 0 && n < 0.1 ? 4 : 2,
  }).format(n);
const names = (rows: StoryEntity[]) =>
  rows
    .slice(0, 2)
    .map((row) => `“${row.name}”`)
    .join(" and ") + (rows.length > 2 ? ` and ${rows.length - 2} more` : "");
/** Paragraphs are generated from confirmed facts, never model-invented numbers or causal claims. */
export function entityStories(
  entities: StoryEntity[],
  kind: string,
  currency: string,
): InsightStory[] {
  const groups = new Map<string, StoryEntity[]>();
  for (const row of entities) {
    if (row.goal === "RESULTS") continue;
    const key = JSON.stringify([row.goal, row.definition ?? ""]);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.values()].map((group) => {
    const goal = group[0].goal.replaceAll("_", " ").toLowerCase(),
      known = group.filter((row) => valid(row.metrics.results)),
      positive = known.filter((row) => row.metrics.results! > 0);
    if (!positive.length)
      return {
        title: `${kind} · ${goal}`,
        text:
          known.length === group.length
            ? `No ${goal} were recorded for these ${kind.toLowerCase()}s in this period.`
            : `There is not enough confirmed ${goal} data to identify a leading ${kind.toLowerCase()} for this period.`,
      };
    const max = Math.max(...positive.map((row) => row.metrics.results!)),
      leaders = positive.filter(
        (row) => Math.abs(row.metrics.results! - max) < 1e-9,
      ),
      lead = leaders[0];
    let text =
      positive.length === 1 && known.length === 1
        ? `${names(leaders)} recorded ${number(max)} ${goal}.`
        : `${names(leaders)} ${leaders.length > 1 ? "share the highest reported count" : "has the highest reported count"} with ${number(max)} ${goal}${leaders.length > 1 ? " each" : ""}.`;
    if (leaders.length === 1) {
      const m = lead.metrics;
      if (valid(m.cpr))
        text += ` ${goal === "reach" ? "Cost per 1,000 people reached" : "Cost per result"} was ${money(m.cpr, currency)}.`;
      if (valid(m.roas)) text += ` Purchase ROAS was ${number(m.roas)}×.`;
      if (valid(m.purchaseValue))
        text += ` Purchase conversion value was ${money(m.purchaseValue, currency)}.`;
    }
    const eligible = (goal === "reach" ? [] : positive).filter(
      (row) => row.metrics.results! >= 10 && valid(row.metrics.cpr),
    );
    if (eligible.length > 1) {
      const low = Math.min(...eligible.map((row) => row.metrics.cpr!)),
        efficient = eligible.filter(
          (row) => Math.abs(row.metrics.cpr! - low) < 1e-9,
        );
      if (efficient.length < eligible.length) {
        if (
          efficient.length === 1 &&
          leaders.length === 1 &&
          efficient[0].id === lead.id
        )
          text +=
            " The volume leader also had the lowest cost per result among items with at least 10 results.";
        else
          text += ` Among ${kind.toLowerCase()}s with at least 10 results, ${names(efficient)} ${efficient.length > 1 ? "share" : "has"} the lowest cost per result at ${money(low, currency)}.`;
      }
    } else if (max < 10)
      text +=
        " This is an early volume signal, with fewer than 10 results per item.";
    const returns = positive.filter(
      (row) => row.metrics.results! >= 10 && valid(row.metrics.roas),
    );
    if (
      returns.length > 1 &&
      new Set(returns.map((row) => row.metrics.roas)).size > 1
    ) {
      const best = Math.max(...returns.map((row) => row.metrics.roas!)),
        top = returns.filter(
          (row) => Math.abs(row.metrics.roas! - best) < 1e-9,
        );
      if (top.length === 1 && leaders.length === 1 && top[0].id === lead.id)
        text += ` ${names(top)} also leads purchase ROAS among items with at least 10 results.`;
      else
        text += ` The highest reported purchase ROAS among items with at least 10 results was ${number(best)}× for ${names(top)}.`;
    }
    const revenues = group.filter((row) => valid(row.metrics.purchaseValue));
    if (revenues.length > 1) {
      const maxValue = Math.max(
          ...revenues.map((row) => row.metrics.purchaseValue!),
        ),
        top = revenues.filter(
          (row) => Math.abs(row.metrics.purchaseValue! - maxValue) < 1e-9,
        );
      if (top.length === 1 && leaders.length === 1 && top[0].id === lead.id)
        text += ` ${names(top)} also has the highest reported purchase conversion value.`;
      else
        text += ` ${names(top)} ${top.length > 1 ? "share" : "has"} the highest reported purchase conversion value at ${money(maxValue, currency)}.`;
    }
    if (known.length < group.length)
      text += ` Result counts are unavailable for ${group.length - known.length} other ${kind.toLowerCase()}${group.length - known.length === 1 ? "" : "s"}.`;
    return { title: `${kind} · ${goal}`, text };
  });
}
export function campaignStories(
  campaigns: CampaignPerformance[],
  currency: string,
) {
  return entityStories(
    campaigns.map((c) => ({
      id: c.id ?? c.name,
      name: c.name,
      goal: c.objective,
      definition: c.resultAction,
      metrics: c.current,
    })),
    "Campaign",
    currency,
  );
}
export function creativeStories(
  creatives: Pick<AnalysisCreative, "entity" | "campaignName" | "campaignId">[],
  currency: string,
) {
  const ads: StoryEntity[] = creatives.map(({ entity }) => ({
    id: entity.id,
    name: entity.name,
    goal: entity.comparison.objective,
    definition: entity.selectedResult,
    metrics: entity.comparison.current,
  }));
  const aggregate = (kind: "Campaign" | "Ad set") => {
    const grouped = new Map<string, StoryEntity[]>();
    creatives.forEach((creative, i) => {
      const ad = ads[i];
      if (ad.goal === "REACH") return;
      const parent =
        kind === "Ad set" ? creative.entity.adsetId : creative.campaignId;
      if (!parent) return;
      const name =
        kind === "Ad set"
          ? `${creative.entity.adsetName} (${creative.campaignName})`
          : creative.campaignName;
      const key = JSON.stringify([parent, ad.goal, ad.definition]);
      const row = { ...ad, id: key, name };
      const group = grouped.get(key);
      if (group) group.push(row);
      else grouped.set(key, [row]);
    });
    return [...grouped.values()].map((rows) => {
      const sum = (key: keyof StoryEntity["metrics"]) =>
        rows.every((row) => valid(row.metrics[key]))
          ? rows.reduce((total, row) => total + row.metrics[key]!, 0)
          : null;
      const spend = sum("spend")!,
        results = sum("results"),
        purchaseValue = sum("purchaseValue"),
        roasSpend = sum("roasSpend");
      return {
        ...rows[0],
        metrics: {
          spend,
          results,
          cpr: results != null && results > 0 ? spend / results : null,
          purchaseValue,
          roasSpend,
          roas:
            purchaseValue != null && roasSpend != null && roasSpend > 0
              ? purchaseValue / roasSpend
              : null,
        },
      };
    });
  };
  const all = [
    ...entityStories(ads, "Ad", currency),
    ...entityStories(aggregate("Ad set"), "Ad set", currency),
    ...entityStories(aggregate("Campaign"), "Campaign", currency),
  ];
  const goals = [
    ...new Set(ads.map((ad) => ad.goal.replaceAll("_", " ").toLowerCase())),
  ];
  return goals.flatMap((goal) =>
    all.filter(
      (story) => story.title.slice(story.title.indexOf(" · ") + 3) === goal,
    ),
  );
}
export function trendStory(
  points: AnalysisPoint[],
  metric: AnalysisMetric,
  currency: string,
): InsightStory {
  const known = points.filter((point) => valid(point.values[metric.key])),
    lower = ["cpr", "cpc_link", "cost_per_landing_page_view", "cpm"].includes(
      metric.family,
    ),
    usable = lower
      ? known.filter((point) => point.values[metric.key]! > 0)
      : known;
  if (!usable.length)
    return {
      title: "Daily snapshot",
      text: `No ${lower ? "positive" : "confirmed"} ${metric.label.toLowerCase()} values were reported for this range.`,
    };
  const extreme = (lower ? Math.min : Math.max)(
      ...usable.map((point) => point.values[metric.key]!),
    ),
    leaders = usable.filter(
      (point) => Math.abs(point.values[metric.key]! - extreme) < 1e-9,
    ),
    point = leaders[0];
  const date = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(point.date + "T12:00Z"));
  const value =
    metric.unit === "money"
      ? money(extreme, currency)
      : number(extreme) +
        (metric.unit === "multiple"
          ? "×"
          : metric.unit === "percent"
            ? "%"
            : "");
  return {
    title: "Daily snapshot",
    text: `${date}${leaders.length > 1 ? ` and ${leaders.length - 1} other day${leaders.length > 2 ? "s" : ""}` : ""} ${leaders.length > 1 ? "shared" : "recorded"} the ${lower ? "lowest positive" : "highest"} reported ${metric.label.toLowerCase()}: ${value}. Data is available for ${known.length} of ${points.length} days in this range.`,
  };
}

export function metricStory(
  rows: { name: string; value: number | null }[],
  metric: AnalysisMetric,
  currency: string,
  kind: string,
): InsightStory[] {
  if (!rows.length) return [];
  const lower = [
      "cpr",
      "cpc_link",
      "cost_per_landing_page_view",
      "cpm",
    ].includes(metric.family),
    known = rows.filter(
      (row) => valid(row.value) && (!lower || row.value! > 0),
    );
  if (!known.length)
    return [
      {
        title: `${kind} snapshot`,
        text: `No confirmed ${metric.label.toLowerCase()} values are available for the displayed ${kind.toLowerCase()}s.`,
      },
    ];
  const extreme = (lower ? Math.min : Math.max)(
      ...known.map((row) => row.value!),
    ),
    leaders = known.filter((row) => Math.abs(row.value! - extreme) < 1e-9),
    namesText =
      leaders
        .slice(0, 2)
        .map((row) => `“${row.name}”`)
        .join(" and ") +
      (leaders.length > 2 ? ` and ${leaders.length - 2} more` : "");
  const value =
    metric.unit === "money"
      ? money(extreme, currency)
      : number(extreme) +
        (metric.unit === "percent"
          ? "%"
          : metric.unit === "multiple"
            ? "×"
            : "");
  return [
    {
      title: `${kind} snapshot`,
      text: `${namesText} ${rows.length === 1 ? "recorded" : leaders.length > 1 ? "shared the" : "recorded the"}${rows.length === 1 ? "" : lower ? " lowest positive reported" : " highest reported"} ${metric.label.toLowerCase()}: ${value}.${known.length < rows.length ? ` Values were reported for ${known.length} of ${rows.length} displayed ${kind.toLowerCase()}s.` : ""}`,
    },
  ];
}
