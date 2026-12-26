import { z } from "zod";
import type {
  WebsiteSnapshot,
  WebsiteMetric,
} from "../website-dashboard/model";
const WEBSITE_LABELS: Record<WebsiteMetric, string> = {
  sessions: "Sessions",
  totalUsers: "Total users",
  activeUsers: "Active users",
  newUsers: "New users",
  engagedSessions: "Engaged sessions",
  engagementRate: "Engagement rate",
  bounceRate: "Bounce rate",
  screenPageViews: "Page views",
  eventCount: "Event count",
  keyEvents: "Key events",
  sessionKeyEventRate: "Key event rate",
  averageSessionDuration: "Avg. session duration",
};
import {
  formatGscMetric,
  type GscSnapshot,
  type GscMetric,
  GSC_LABELS,
} from "../search-console/model";
import { searchConsoleSiteLabel } from "../search-console/site-label";
import { countryPresentation } from "../country-presentation";
export const reportRequestSchema = z.object({
  source: z.enum(["ga4", "search-console"]),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkedAt: z.string().datetime(),
  confirmQuerySharing: z.boolean().optional(),
  sections: z
    .array(
      z.enum([
        "overview",
        "trend",
        "channels",
        "pages",
        "pageTitles",
        "devices",
        "countries",
        "queries",
      ]),
    )
    .min(1)
    .max(8)
    .default(["overview", "trend", "pages", "devices", "countries"]),
});
export type PerformanceReportRequest = z.infer<typeof reportRequestSchema>;
const cell = z.string();
const series = z.object({
  key: z.string(),
  label: z.string(),
  color: z.string().regex(/^[0-9a-fA-F]{6}$/),
});
export const performanceReportSchema = z.object({
  version: z.literal(1),
  designVersion:z.number().int().optional(),
  kind: z.literal("performance"),
  source: z.enum(["ga4", "search-console", "unified"]),
  title: z.string(),
  accountName: z.string(),
  propertyName: z.string(),
  timezone: z.string(),
  checkedAt: z.string(),
  current: z.object({ startIso: z.string(), endIso: z.string() }),
  previous: z.object({ startIso: z.string(), endIso: z.string() }),
  summary: z.string(),
  warnings: z.array(z.string()),
  sections: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      description: z.string().optional(),
      columns: z.array(z.string()),
      rows: z.array(z.array(cell)),
    }),
  ),
  trend: z
    .object({
      series: z.array(series),
      points: z.array(
        z.object({ date: z.string(), values: z.array(z.number().nullable()) }),
      ),
    })
    .optional(),
  reportBranding: z
    .object({
      mode: z.enum(["nextreport", "agency", "hidden"]),
      agencyName: z.string().nullable(),
      agencyLogoUrl: z.string().nullable().optional(),
    })
    .optional(),
});
export type PerformanceReport = z.infer<typeof performanceReportSchema>;

/** Preview data is private. Search queries require a deliberate choice on each new report. */
export function defaultPerformanceSections(data: PerformanceReport) {
  const selected = data.sections.map((section) => section.key).filter((key) => key !== "queries" && key !== "pageTitles");
  if (data.trend) selected.push("trend");
  return selected;
}

export const isPerformanceReport = (v: unknown): v is PerformanceReport =>
  performanceReportSchema.safeParse(v).success;
export const reportTitle = (source: PerformanceReportRequest["source"]) =>
  source === "ga4" ? "Website Analytics" : "Search Performance";
export const reportCapturedAt = (value: string, timezone: string) =>
  new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(value));
export const reportRange = (p: { startIso: string; endIso: string }) =>
  `${new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(p.startIso + "T12:00Z"))} – ${new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(p.endIso + "T12:00Z"))}`;
const fmt = (v: number | null | undefined, digits = 0) =>
  v == null
    ? "—"
    : new Intl.NumberFormat("en", { maximumFractionDigits: digits }).format(v);
export function websiteReportMetric(
  key: WebsiteMetric,
  value: number | null | undefined,
) {
  if (value == null) return "—";
  if (["engagementRate", "bounceRate", "sessionKeyEventRate"].includes(key))
    return fmt(value * 100, 1) + "%";
  if (key === "averageSessionDuration")
    return `${Math.floor(Math.round(value) / 60)}m ${Math.round(value) % 60}s`;
  return fmt(value, key === "keyEvents" ? 1 : 0);
}
export function reportChange(
  current: number | null | undefined,
  previous: number | null | undefined,
  rate = false,
) {
  if (current == null || previous == null) return "Unavailable";
  const delta = current - previous;
  if (!delta) return "No change";
  if (rate)
    return `${delta > 0 ? "+" : ""}${fmt(delta * 100, 1)} percentage points`;
  if (!previous) return "New activity";
  return `${delta > 0 ? "+" : ""}${fmt((delta / previous) * 100, 1)}%`;
}
const section = (
  key: string,
  title: string,
  columns: string[],
  rows: string[][],
  description?: string,
) => ({ key, title, columns, rows, description });
function trendDays(start: string, end: string) {
  const result: string[] = [];
  for (
    let d = Date.parse(start + "T12:00Z");
    d <= Date.parse(end + "T12:00Z");
    d += 86400000
  )
    result.push(new Date(d).toISOString().slice(0, 10));
  return result;
}
export function buildPerformanceReport(
  snapshot: WebsiteSnapshot | GscSnapshot,
  source: PerformanceReportRequest["source"],
  accountName: string,
  chosen: PerformanceReportRequest["sections"],
): PerformanceReport {
  const selected = new Set(chosen),
    ga = source === "ga4" ? (snapshot as WebsiteSnapshot) : null,
    gsc = source === "search-console" ? (snapshot as GscSnapshot) : null;
  const data: PerformanceReport = {
    version: 1,
    kind: "performance",
    source,
    title: reportTitle(source),
    accountName,
    propertyName: ga
      ? ga.property.displayName
      : searchConsoleSiteLabel(gsc!.siteUrl),
    timezone: ga ? ga.property.timezone : "America/Los_Angeles",
    checkedAt: snapshot.checkedAt,
    current: snapshot.currentPeriod,
    previous: snapshot.previousPeriod,
    summary: "",
    warnings: ga
      ? [...ga.warnings]
      : [
          "Search Console reports completed days in Pacific time, with a reporting delay. Query and page tables may omit anonymized searches; their rows may not sum to account totals.",
        ],
    sections: [],
  };
  if (ga) {
    const a = ga.current,
      b = ga.previous;
    const lines = [
      `This report covers ${reportRange(data.current)}, compared with the preceding equal-length period (${reportRange(data.previous)}).`,
    ];
    if (a.sessions !== null)
      lines.push(
        `The website recorded ${fmt(a.sessions)} sessions${b.sessions !== null ? ` compared with ${fmt(b.sessions)} previously (${reportChange(a.sessions, b.sessions)})` : "; the previous session total was unavailable"}.`,
      );
    if (a.engagementRate !== null)
      lines.push(
        `Engagement rate was ${websiteReportMetric("engagementRate", a.engagementRate)}${b.engagementRate !== null ? `, compared with ${websiteReportMetric("engagementRate", b.engagementRate)} previously` : ""}.`,
      );
    if (a.keyEvents !== null)
      lines.push(
        `Visitors generated ${fmt(a.keyEvents, 1)} key events${b.keyEvents !== null ? ` compared with ${fmt(b.keyEvents, 1)} previously` : ""}.`,
      );
    lines.push(
      "Key events reflect the actions configured in Google Analytics; counts alone do not establish lead quality or business value.",
    );
    if (a.sessions !== null && b.sessions !== null) {
      const direction =
        a.sessions > b.sessions
          ? "grew"
          : a.sessions < b.sessions
            ? "declined"
            : "held steady";
      lines.unshift(`Website traffic ${direction} during the selected period.`);
    }
    data.summary = lines.join(" ");
    data.warnings.push(
      "GA4 data can take 24–48 hours to settle. This report preserves the dashboard snapshot shown at generation.",
    );
    if (selected.has("overview")) {
      const keys: WebsiteMetric[] = [
        "sessions",
        "totalUsers",
        "activeUsers",
        "newUsers",
        "screenPageViews",
        "engagementRate",
        "bounceRate",
        "eventCount",
        "keyEvents",
        "averageSessionDuration",
      ];
      data.sections.push(
        section(
          "overview",
          "Audience & engagement",
          ["Metric", "Selected period", "Previous period", "Change"],
          keys
            .filter((k) => a[k] !== undefined)
            .map((k) => [
              WEBSITE_LABELS[k],
              websiteReportMetric(k, a[k]),
              websiteReportMetric(k, b[k]),
              reportChange(
                a[k],
                b[k],
                ["engagementRate", "bounceRate"].includes(k),
              ),
            ]),
        ),
      );
    }
    if (selected.has("channels") && ga.channels.length)
      data.sections.push(
        section(
          "channels",
          "Traffic acquisition",
          ["Channel", "Sessions", "Engagement rate", "Key events"],
          ga.channels.map((r) => [
            r.name,
            fmt(r.sessions),
            websiteReportMetric("engagementRate", r.engagementRate),
            fmt(r.keyEvents, 1),
          ]),
        ),
      );
    if (selected.has("pages") && ga.pages.length)
      data.sections.push(
        section(
          "pages",
          "Top landing pages",
          ["Page", "Sessions", "Engagement rate", "Key events"],
          ga.pages.map((r) => [
            r.name,
            fmt(r.sessions),
            websiteReportMetric("engagementRate", r.engagementRate),
            fmt(r.keyEvents, 1),
          ]),
        ),
      );
    if (selected.has("pageTitles") && ga.pageTitles?.length)
      data.sections.push(
        section(
          "pageTitles",
          "Top page titles by views",
          ["Page title", "Views"],
          ga.pageTitles.map((r) => [r.name, fmt(r.screenPageViews)]),
          "Views include repeated views. Landing pages count sessions that began on a page.",
        ),
      );
    if (selected.has("devices") && ga.devices?.length)
      data.sections.push(
        section(
          "devices",
          "Devices",
          ["Device", "Sessions", "Engaged sessions", "Key events"],
          ga.devices.map((r) => [
            r.name,
            fmt(r.sessions),
            fmt(r.engagedSessions),
            fmt(r.keyEvents, 1),
          ]),
        ),
      );
    if (selected.has("countries") && ga.countries?.length)
      data.sections.push(
        section(
          "countries",
          "Countries",
          ["Country", "Active users"],
          ga.countries.map((r) => [r.name, fmt(r.activeUsers)]),
        ),
      );
    if (selected.has("trend")) {
      const byDate = new Map(
        ga.trend.map((r) => [
          r.date.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3"),
          r,
        ]),
      );
      data.trend = {
        series: [
          { key: "sessions", label: "Sessions", color: "2563EB" },
          { key: "keyEvents", label: "Key events", color: "7C3AED" },
        ],
        points: trendDays(data.current.startIso, data.current.endIso).map(
          (date) => ({
            date,
            values: [
              byDate.get(date)?.sessions ?? null,
              byDate.get(date)?.keyEvents ?? null,
            ],
          }),
        ),
      };
    }
  } else if (gsc) {
    const a = gsc.current,
      b = gsc.previous;
    const direction =
      a.impressions > b.impressions && a.clicks > b.clicks
        ? "Search visibility grew, with more clicks from Google Search."
        : a.impressions > b.impressions && a.clicks < b.clicks
          ? "The website appeared more often in Google Search, but that extra visibility did not translate into more clicks."
          : a.clicks > b.clicks
            ? "The website attracted more clicks from Google Search this period."
            : a.clicks < b.clicks
              ? "Google Search brought fewer clicks to the website this period."
              : "Clicks from Google Search held steady this period.";
    const sentences = [
      `${direction} During ${reportRange(data.current)}, Google Search delivered ${fmt(a.clicks)} clicks to the website, compared with ${fmt(b.clicks)} in the preceding equal-length period (${reportChange(a.clicks, b.clicks)}).`,
      `The site appeared ${fmt(a.impressions)} times in search results compared with ${fmt(b.impressions)} previously.`,
    ];
    if (a.ctr !== null)
      sentences.push(
        `Average click-through rate was ${formatGscMetric("ctr", a.ctr)}${b.ctr !== null ? ` versus ${formatGscMetric("ctr", b.ctr)} previously` : ""}.`,
      );
    if (a.position !== null)
      sentences.push(
        `Average position was ${formatGscMetric("position", a.position)}${b.position !== null ? ` versus ${formatGscMetric("position", b.position)} previously` : ""}. A lower position number indicates a higher average ranking; changes in queries and result mix can affect this average.`,
      );
    if (a.ctr === null && a.position === null)
      sentences.push(
        "Click-through rate and average position were unavailable for this period.",
      );
    data.summary = sentences.join(" ");
    if (selected.has("overview"))
      data.sections.push(
        section(
          "overview",
          "Search visibility",
          ["Metric", "Selected period", "Previous period", "Change"],
          (["clicks", "impressions", "ctr", "position"] as GscMetric[]).map(
            (k) => [
              GSC_LABELS[k],
              formatGscMetric(k, a[k]),
              formatGscMetric(k, b[k]),
              k === "position"
                ? a[k] == null || b[k] == null
                  ? "Unavailable"
                  : `${fmt(a[k]! - b[k]!, 2)} positions`
                : reportChange(a[k], b[k], k === "ctr"),
            ],
          ),
        ),
      );
    for (const [key, title] of [
      ["queries", "Top search queries"],
      ["pages", "Top pages"],
      ["countries", "Countries"],
      ["devices", "Devices"],
    ] as const) {
      if (selected.has(key) && gsc[key].length)
        data.sections.push(
          section(
            key,
            title,
            [
              key === "queries"
                ? "Query"
                : key === "pages"
                  ? "Page"
                  : key === "countries"
                    ? "Country"
                    : "Device",
              "Clicks",
              "Impressions",
              "CTR",
              "Position",
            ],
            gsc[key].map((r) => [
              key === "countries" ? countryPresentation(r.name).name : r.name,
              ...(
                ["clicks", "impressions", "ctr", "position"] as GscMetric[]
              ).map((k) => formatGscMetric(k, r[k])),
            ]),
            "Selected-period results; ordered as reported by Search Console.",
          ),
        );
    }
    if (selected.has("trend")) {
      const byDate = new Map(gsc.trend.map((r) => [r.name, r]));
      data.trend = {
        series: [
          { key: "clicks", label: "Clicks", color: "2563EB" },
          { key: "impressions", label: "Impressions", color: "7C3AED" },
        ],
        points: trendDays(data.current.startIso, data.current.endIso).map(
          (date) => ({
            date,
            values: [
              byDate.get(date)?.clicks ?? null,
              byDate.get(date)?.impressions ?? null,
            ],
          }),
        ),
      };
    }
  }
  if (
    data.sections.some((section) =>
      section.rows.some((row) => row.some((value) => value.length > 125)),
    )
  )
    data.warnings.push(
      "Long labels are shortened in the PPTX for readability. The browser report retains the full labels.",
    );
  if (snapshot.empty)
    data.warnings.push(
      "The source reported no activity for the selected period. Missing daily observations are not treated as zero.",
    );
  return data;
}
export function dashboardReportHref(
  clientId: string,
  source: PerformanceReportRequest["source"],
  snapshot: {
    currentPeriod: { startIso: string; endIso: string };
    checkedAt: string;
    days?: number;
    rangeMode?: string;
    rangeKey?: string;
  },
) {
  return `/clients/${encodeURIComponent(clientId)}/reports/performance/new?${new URLSearchParams({ source, start: snapshot.currentPeriod.startIso, end: snapshot.currentPeriod.endIso, checkedAt: snapshot.checkedAt, back: `/performance/${source === "ga4" ? "google-analytics" : "search-console"}?${new URLSearchParams({ client: clientId, period: !snapshot.rangeMode && !snapshot.rangeKey?.includes(":") && [7, 30].includes(snapshot.days ?? 0) ? String(snapshot.days) : "custom", start: snapshot.currentPeriod.startIso, end: snapshot.currentPeriod.endIso })}` })}`;
}

export function chartGeometry(
  points: NonNullable<PerformanceReport["trend"]>["points"],
  index: number,
  w = 800,
  h = 240,
) {
  const max = Math.max(
    4,
    Math.ceil(Math.max(0, ...points.map((p) => p.values[index] ?? 0)) / 4) * 4,
  );
  const segments: { x: number; y: number }[][] = [];
  let segment: { x: number; y: number }[] = [];
  for (let i = 0; i < points.length; i++) {
    const v = points[i].values[index];
    if (v == null) {
      if (segment.length) segments.push(segment);
      segment = [];
    } else
      segment.push({
        x: points.length === 1 ? w / 2 : (i / (points.length - 1)) * w,
        y: h - (v / max) * h,
      });
  }
  if (segment.length) segments.push(segment);
  return { max, segments };
}
