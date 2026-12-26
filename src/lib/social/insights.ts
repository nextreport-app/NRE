import { ServiceError } from "../service-error";
import { mapConcurrent } from "../concurrent-work";
import { socialGraph, SocialGraphError } from "./graph";
import {
  count,
  reportingMidnight,
  shiftDay,
  socialDay,
  type SocialPeriod,
  type SocialPlatform,
  type SocialValue,
  type SocialMode,
  type SocialMetric,
} from "./model";
import { socialMetricCatalog, type SocialMetricSpec } from "./catalog";
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const rows = (value: unknown) =>
  Array.isArray(value)
    ? value
        .map(record)
        .filter((value): value is Record<string, unknown> => !!value)
    : [];
/** Native, explicitly named paid/organic values only; never derive organic by subtracting ads metrics. */
function values(
  value: unknown,
  sumParts = true,
): Partial<Record<SocialMode, number>> {
  const direct = count(value);
  if (direct !== null) return { all: direct };
  const object = record(value);
  if (!object) return {};
  const all = count(object.total),
    paid = count(object.paid),
    organic = count(object.organic ?? object.unpaid ?? object.non_paid);
  return {
    ...(all !== null ? { all } : {}),
    ...(paid !== null && organic !== null ? { paid, organic } : {}),
    ...(sumParts && all === null && paid !== null && organic !== null
      ? { all: paid + organic }
      : {}),
  };
}
export function parseSocialInsight(
  raw: Record<string, unknown>,
  spec: SocialMetricSpec,
  period: SocialPeriod,
): Partial<Record<SocialMode, SocialValue>> {
  const days =
      Math.round(
        (Date.parse(period.end) - Date.parse(period.start)) / 86400000,
      ) + 1,
    series = (map: Map<string, number>) =>
      Array.from({ length: days }, (_, index) => {
        const date = shiftDay(period.start, index);
        return { date, value: map.get(date) ?? null };
      });
  const item = rows(raw.data).find((row) => row.name === spec.apiMetric);
  if (!item)
    return {
      all: {
        value: null,
        series: [],
        reason: "Meta returned no data for this metric.",
      },
    };
  const totals = record(item.total_value);
  if (totals && count(totals.value) !== null)
    return { all: { value: count(totals.value), series: [] } };
  const rawValues = rows(item.values);
  if (!spec.additive) {
    if (item.period !== "total_over_range" || rawValues.length !== 1)
      return {
        all: {
          value: null,
          series: [],
          reason: "A unique total for the exact date range is unavailable.",
        },
      };
    const total = values(rawValues[0].value, false);
    return Object.fromEntries(
      Object.entries(total).map(([mode, value]) => [
        mode,
        { value, series: [] },
      ]),
    ) as Partial<Record<SocialMode, SocialValue>>;
  }
  if (item.period !== "day")
    return {
      all: { value: null, series: [], reason: "Daily values are unavailable." },
    };
  const modes: Partial<Record<SocialMode, Map<string, number>>> = {
      all: new Map(),
    },
    duplicates = new Set<string>();
  for (const row of rawValues) {
    if (
      typeof row.end_time !== "string" ||
      !Number.isFinite(Date.parse(row.end_time))
    )
      continue;
    const date = socialDay(new Date(Date.parse(row.end_time) - 1));
    if (date < period.start || date > period.end) continue;
    if (duplicates.has(date))
      return {
        all: {
          value: null,
          series: [],
          reason: "Meta returned duplicate daily values.",
        },
      };
    duplicates.add(date);
    for (const [mode, value] of Object.entries(values(row.value))) {
      const key = mode as SocialMode;
      modes[key] ??= new Map();
      modes[key]!.set(date, value);
    }
  }
  const result: Partial<Record<SocialMode, SocialValue>> = {};
  for (const [mode, map] of Object.entries(modes)) {
    const points = series(map),
      complete = points.every((point) => point.value !== null);
    result[mode as SocialMode] = {
      value: complete
        ? points.reduce((sum, point) => sum + (point.value ?? 0), 0)
        : null,
      series: points,
      ...(!complete
        ? {
            reason:
              "Some daily values are unavailable; a full-period total is not estimated.",
          }
        : {}),
    };
  }
  return result;
}
// Bound additive requests to 30 reporting days. Stitch only complete adjoining
// windows in the same activity scope. Reach and other unique totals must come
// from a single native range response or remain unavailable.
function splitPeriod(period: SocialPeriod) {
  const last = shiftDay(period.start, 29);
  return last < period.end
    ? [
        { start: period.start, end: last },
        { start: shiftDay(last, 1), end: period.end },
      ]
    : [period];
}
export async function fetchSocialMetric(
  id: string,
  token: string,
  platform: SocialPlatform,
  spec: SocialMetricSpec,
  period: SocialPeriod,
): Promise<Partial<Record<SocialMode, SocialValue>>> {
  try {
    const [first, last] = splitPeriod(period);
    if (spec.additive && last) {
      const a = await fetchSocialMetric(id, token, platform, spec, first);
      const b = await fetchSocialMetric(id, token, platform, spec, last);
      const joined: Partial<Record<SocialMode, SocialValue>> = {};
      for (const mode of ["all", "organic", "paid"] as const) {
        const x = a[mode],
          y = b[mode];
        if (!x && !y) continue;
        const series = [...(x?.series ?? []), ...(y?.series ?? [])];
        joined[mode] =
          x?.value != null && y?.value != null
            ? { value: x.value + y.value, series }
            : {
                value: null,
                series,
                reason:
                  x?.reason ??
                  y?.reason ??
                  "Some dates are unavailable. A partial total would be misleading.",
              };
      }
      return joined;
    }
    const params: Record<string, string> = {
      metric: spec.apiMetric,
      period: spec.period,
      since: String(reportingMidnight(period.start)),
      until: String(reportingMidnight(shiftDay(period.end, 1))),
    };
    if (platform === "instagram" && spec.metricType)
      params.metric_type = spec.metricType;
    const raw = await socialGraph(`${id}/insights`, params, token);
    return parseSocialInsight(raw, spec, period);
  } catch (error) {
    if (error instanceof ServiceError && error.status === 503) throw error;
    if (
      error instanceof SocialGraphError &&
      ["expired", "rate"].includes(error.kind)
    )
      throw error;
    return {
      all: {
        value: null,
        series: [],
        reason:
          error instanceof SocialGraphError && error.kind === "permission"
            ? "Meta has not granted access to this metric. Reconnect to review permissions."
            : "Not available for this account or reporting period.",
      },
    };
  }
}
export async function fetchSocialOverviewMetrics(
  id: string,
  token: string,
  platform: SocialPlatform,
  current: SocialPeriod,
  previous: SocialPeriod,
): Promise<SocialMetric[]> {
  const catalog = socialMetricCatalog(platform);
  const result = catalog.map<SocialMetric>((spec) => ({
    key: spec.key,
    label: spec.label,
    definition: spec.definition,
    current: {},
    previous: {},
  }));
  const tasks: Array<() => Promise<void>> = [];
  const series = new Map<string, SocialValue["series"]>();
  catalog.forEach((spec, index) => {
    for (const [key, period] of [
      ["current", current],
      ["previous", previous],
    ] as const) {
      tasks.push(async () => {
        result[index][key] = await fetchSocialMetric(
          id,
          token,
          platform,
          spec,
          period,
        );
      });
    }
    if (platform === "instagram" && spec.key === "views") {
      // Range totals and daily graphs are separate native requests; never sum unique reach.
      for (const [key, period] of [
        ["current", current],
        ["previous", previous],
      ] as const)
        tasks.push(async () => {
          try {
            const points: SocialValue["series"] = [];
            for (const part of splitPeriod(period)) {
              const raw = await socialGraph(
                `${id}/insights`,
                {
                  metric: spec.apiMetric,
                  period: "day",
                  metric_type: "time_series",
                  since: String(reportingMidnight(part.start)),
                  until: String(reportingMidnight(shiftDay(part.end, 1))),
                },
                token,
              );
              const parsed = parseSocialInsight(
                raw,
                { ...spec, metricType: undefined },
                part,
              );
              if (!parsed.all?.series.length) return;
              points.push(...parsed.all.series);
            }
            series.set(`${index}:${key}`, points);
          } catch (error) {
            if (error instanceof ServiceError && error.status === 503)
              throw error;
            if (
              error instanceof SocialGraphError &&
              ["expired", "rate"].includes(error.kind)
            )
              throw error;
          }
        });
    }
  });
  // The existing six-request ceiling applies to both totals and native daily series.
  await mapConcurrent(tasks, 6, (run) => run());
  result.forEach((metric, index) => {
    for (const key of ["current", "previous"] as const) {
      const daily = series.get(`${index}:${key}`);
      if (daily && metric[key].all) metric[key].all!.series = daily;
    }
  });
  return result;
}
