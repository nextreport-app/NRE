import { z } from "zod";
import { evidenceSections, type SavedNote } from "./evidence";
import {
  monthPeriod,
  previousCompleteMonth,
} from "../nre/report-period-selection";
import { ServiceError } from "../service-error";
import { reportCapturedAt, type PerformanceReport } from "./model";

export const sources = {
  META: "Meta Ads",
  GA4: "Google Analytics 4",
  SEARCH_CONSOLE: "Google Search Console",
} as const;
type Platform = keyof typeof sources;
export type MonthlySource = {
  version: string;
  platform: Platform;
  name: string;
  property: string;
  zone: string;
  captured: string;
  metrics: string[][];
};
export const monthSchema = z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/);
const note = z
  .string()
  .trim()
  .max(160)
  .refine(
    (value) => !/[\p{Cc}]/u.test(value) && !/\S{55}/.test(value),
    "Use plain text without long links.",
  );
export const monthlyRequest = z
  .object({
    action: z.literal("monthly"),
    month: monthSchema,
    versions: z
      .array(z.string().regex(/^[a-f0-9]{64}$/))
      .min(2)
      .max(3),
    finding: note,
    recommendation: note,
    nextStep: note,
    reviewed: z.literal(true),
    evidence: z
      .array(z.string().regex(/^[a-f0-9]{64}$/))
      .max(5)
      .optional(),
  })
  .strict();
export type MonthlyRequest = z.infer<typeof monthlyRequest>;

export function closedMonth(month: string, timezone: string, now = new Date()) {
  if (
    !monthSchema.safeParse(month).success ||
    month > previousCompleteMonth(now, timezone).startIso.slice(0, 7)
  )
    throw new ServiceError("Choose a completed calendar month.");
  return monthPeriod(month, now, timezone);
}

/** The owner previews the exact projection used on the server. No source rows, IDs,
 * private queries or internal names are embedded in a client-facing report. */
export function composeMonthly(
  client: { accountName: string; timezone: string },
  current: PerformanceReport["current"],
  selected: MonthlySource[],
  notes: Pick<MonthlyRequest, "finding" | "recommendation" | "nextStep">,
  extras: SavedNote[] = [],
): PerformanceReport {
  if (
    selected.length < 2 ||
    new Set(selected.map((s) => s.platform)).size !== selected.length
  )
    throw new ServiceError(
      "Select one report per source for at least two sources.",
    );
  const labels = selected.map((s) => sources[s.platform]);
  const omitted = Object.values(sources).filter(
    (name) => !labels.includes(name),
  );
  const summary = [
    "Each source measures different actions. Results are shown separately to avoid double counting.",
    ...(extras.length
      ? [
          "Supporting sections use their own observation dates. They do not change the monthly totals.",
        ]
      : []),
    ...(omitted.length
      ? [omitted.join(", ") + " is excluded from this report."]
      : []),
    ...[
      ["Finding", notes.finding],
      ["Recommendation", notes.recommendation],
      ["Next step", notes.nextStep],
    ]
      .filter(([, value]) => value.trim())
      .map(
        ([label, value]) =>
          label + " — " + value.trim().replace(/[.!?]*$/, "."),
      ),
  ].join(" ");
  const start = new Date(current.startIso + "T00:00:00Z");
  const previous = previousCompleteMonth(start, "UTC");
  return {
    version: 1,
    kind: "performance",
    source: "unified",
    title: "Unified monthly client report",
    accountName: client.accountName,
    propertyName: labels.join(" · "),
    timezone: client.timezone,
    checkedAt: selected.map((s) => s.captured).sort()[0],
    current,
    previous,
    summary,
    warnings: [],
    sections: [
      ...selected.map((s) => ({
        key: s.platform,
        title: sources[s.platform],
        columns: ["Metric", "Reporting month"],
        rows: s.metrics,
      })),
      ...evidenceSections(extras),
      {
        key: "coverage",
        title: "Sources and reporting times",
        columns: ["Report scope", "Source"],
        rows: selected.flatMap((s) => [
          [s.property, sources[s.platform]],
          [
            (s.platform === "META" && s.version !== "live" ? "Report saved " : "Data checked ") +
              reportCapturedAt(s.captured, s.zone) +
              " · " +
              s.zone,
            sources[s.platform],
          ],
        ]),
      },
    ],
  };
}
