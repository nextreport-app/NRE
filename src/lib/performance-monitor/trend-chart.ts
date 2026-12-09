import type { AnalysisMetric, AnalysisPoint } from "./analysis";
export const confirmed = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;
export function defaultTrendCompanion(
  primary: AnalysisMetric,
  catalog: AnalysisMetric[],
  points: AnalysisPoint[],
) {
  const available = catalog.filter(
    (m) =>
      m.key !== primary.key && points.some((p) => confirmed(p.values[m.key])),
  );
  const paired =
    primary.family === "results" && primary.goal
      ? available.find((m) => m.family === "cpr" && m.goal === primary.goal)
      : primary.family === "cpr" && primary.goal
        ? available.find(
            (m) => m.family === "results" && m.goal === primary.goal,
          )
        : undefined;
  return (
    paired ??
    (primary.family === "spend"
      ? available.find((m) => m.family === "results")
      : available.find((m) => m.family === "spend")) ??
    available.find((m) => !["results", "cpr", "roas"].includes(m.family))
  );
}
/** Three consecutive calendar days, with confirmed observations including genuine zero. */
export function trailingAverage(
  points: AnalysisPoint[],
  key: string,
): (number | null)[] {
  return points.map((_, index) => {
    if (index < 2) return null;
    const days = points.slice(index - 2, index + 1);
    if (
      days.some((p) => !confirmed(p.values[key])) ||
      days.some(
        (p, i) =>
          i > 0 &&
          Date.parse(p.date) - Date.parse(days[i - 1].date) !== 86400000,
      )
    )
      return null;
    return days.reduce((n, p) => n + p.values[key]!, 0) / 3;
  });
}
export function trendStats(points: AnalysisPoint[], metric: AnalysisMetric) {
  const known = points.flatMap((p, index) =>
    confirmed(p.values[metric.key])
      ? [{ index, value: p.values[metric.key]! }]
      : [],
  );
  if (!known.length) return null;
  return {
    known: known.length,
    average: known.reduce((n, p) => n + p.value, 0) / known.length,
    high: known.reduce((a, b) => (b.value > a.value ? b : a)),
    low: known.reduce((a, b) => (b.value < a.value ? b : a)),
  };
}
export function trendSegments(
  values: (number | null)[],
  dates: string[],
  x: (index: number) => number,
  y: (value: number) => number,
) {
  const groups: { x: number; y: number }[][] = [];
  values.forEach((v, i) => {
    if (!confirmed(v)) return;
    const prior = groups.at(-1);
    if (
      i > 0 &&
      confirmed(values[i - 1]) &&
      Date.parse(dates[i]) - Date.parse(dates[i - 1]) === 86400000 &&
      prior
    )
      prior.push({ x: x(i), y: y(v) });
    else groups.push([{ x: x(i), y: y(v) }]);
  });
  return groups;
}
export function trendMaximum(values: (number | null)[]) {
  const peak = Math.max(0, ...values.filter(confirmed));
  if (!peak) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(peak));
  return (Math.ceil((peak / magnitude) * 2) / 2) * magnitude;
}
