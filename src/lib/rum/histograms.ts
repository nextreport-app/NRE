import { browserMetrics, pages, type Device, type Page, type Sample } from "./pages";

export const serverMetrics = ["document", "route", "overview", "update"] as const;
export type ServerMetric = typeof serverMetrics[number];
export const metrics = [...browserMetrics, ...serverMetrics] as const;
export type Metric = typeof metrics[number];
export type Observation = Omit<Sample, "readings"> & { readings: Partial<Record<Metric, number>> };
export const DAY = 86_400_000;
export const PREFIX = "rum1:";
export const dayKey = (time: number) => new Date(time).toISOString().slice(0, 10);
export const utcDay = (time: number) => Math.floor(time / DAY) * DAY;

// CLS uses thousandths. Bound the number of counters even for fabricated
// samples. Keep the exact threshold edges so a percentile never rounds down.
const edges = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50,
  60, 70, 80, 90, 100, 125, 150, 175, 200, 225, 250, 275, 300, 350, 400, 450,
  500, 550, 600, 650, 700, 750, 800, 900, 1000, 1100, 1200, 1300, 1400,
  1500, 1600, 1700, 1800, 1900, 2000, 2250, 2500, 2750, 3000, 3500, 4000,
  4500, 5000, 6000, 7000, 8000, 9000, 10000, 12500, 15000, 20000, 30000,
  45000, 60000, 90000, 120000, 300000,
];
export const maxValue = (name: Metric) => name === "tasks" ? 100 : name === "CLS" ? 10000 : 300000;

export function parseSample(input: unknown): Sample | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const { page, device, check, readings } = input as Sample;
  if (Object.keys(input).length !== 4 || typeof page !== "string" || !Object.hasOwn(pages, page)
      || (device !== "mobile" && device !== "desktop") || typeof check !== "boolean"
      || !readings || typeof readings !== "object" || Array.isArray(readings)
      || !Object.keys(readings).length) return null;
  for (const [key, value] of Object.entries(readings)) {
    const metric = browserMetrics.find(name => name === key);
    if (!metric || !Number.isSafeInteger(value) || value < 0 || value > maxValue(metric)) return null;
    if ((metric === "ready" || metric === "readySPA") && page !== "ga4") return null;
  }
  return { page, device, check, readings };
}

export type Counter = { key: string; hits: number; expiresAt: Date };
export function countReadings(target: Map<string, Counter>, sample: Observation, release: string, now: number) {
  const { page, device, check, readings } = sample;
  const start = utcDay(now);
  const prefix = PREFIX + [dayKey(start), check ? "check" : "live", page, release, device].join(":");
  for (const metric of metrics) {
    const value = readings[metric];
    if (value == null || !Number.isFinite(value) || value < 0) continue;
    const edge = edges.find(n => n >= value) ?? edges[edges.length - 1];
    const key = prefix + ":" + metric + ":" + edge;
    const current = target.get(key);
    if (current) current.hits++;
    else target.set(key, { key, hits: 1, expiresAt: new Date(start + 28 * DAY) });
  }
}

export type Filter = { page: Page; check: boolean; days: 1 | 7 | 14; release?: string };
type Histogram = Map<number, number>;
export function percentiles(hist: Histogram) {
  const ordered = Array.from(hist).sort(([a], [b]) => a - b);
  const count = ordered.reduce((total, [, n]) => total + n, 0);
  function rank(q: number) {
    let remaining = Math.ceil(count * q);
    for (const [bound, n] of ordered) {
      remaining -= n;
      if (remaining <= 0) return bound;
    }
    return null;
  }
  return { count, p50: rank(.5), p75: rank(.75), p95: rank(.95) };
}

export function summarize(rows: Pick<Counter, "key" | "hits">[], filter: Filter, now: number) {
  const end = utcDay(now) + DAY;
  const start = dayKey(end - filter.days * DAY);
  const previous = dayKey(end - 2 * filter.days * DAY);
  const until = dayKey(end);
  const groups = new Map<string, Histogram>();
  for (const { key, hits } of rows) {
    const [version, day, source, page, release, device, metric, bucket] = key.split(":");
    if (version !== "rum1" || day < previous || day >= until || page !== filter.page ||
        source !== (filter.check ? "check" : "live") || (filter.release && release !== filter.release)) continue;
    const id = [day >= start ? "current" : "previous", device, metric].join(":");
    const hist = groups.get(id) ?? new Map<number, number>();
    const edge = Number(bucket);
    hist.set(edge, (hist.get(edge) ?? 0) + hits);
    groups.set(id, hist);
  }
  return {
    previous, start, today: dayKey(now),
    get(device: Device, metric: Metric, prior = false) {
      const id = [prior ? "previous" : "current", device, metric].join(":");
      return percentiles(groups.get(id) ?? new Map());
    },
  };
}
