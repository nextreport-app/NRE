import { z } from "zod";
import { reportCalendarYesterday } from "../nre/report-period-selection";
export type SocialPlatform = "facebook" | "instagram";
export type SocialMode = "all" | "organic" | "paid";
export type SocialGoal = "discovery" | "engagement" | "enquiries";
export type SocialFormat =
  "IMAGE" | "VIDEO" | "REEL" | "CAROUSEL" | "STORY" | "TEXT" | "OTHER";
export const SOCIAL_REPORT_TIMEZONE = "America/Los_Angeles";
export const SOCIAL_MAX_DAYS = 31;
export const rangeInput = z
  .object({
    platform: z.enum(["facebook", "instagram"]),
    days: z.union([z.literal(7), z.literal(30), z.literal(SOCIAL_MAX_DAYS)]).default(30),
    start: z.string().optional(),
    end: z.string().optional(),
    force: z.boolean().default(false),
  })
  .strict();
export interface SocialPeriod {
  start: string;
  end: string;
}
export interface SocialRange {
  current: SocialPeriod;
  previous: SocialPeriod;
  days: number;
  key: string;
}
export const shiftDay = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86400000)
    .toISOString()
    .slice(0, 10);
const validDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
export function socialRange(
  input: { days?: number; start?: string; end?: string },
  now = new Date(),
): SocialRange {
  const latest = reportCalendarYesterday(now, SOCIAL_REPORT_TIMEZONE),
    end = input.end ?? latest,
    start = input.start ?? shiftDay(end, 1 - (input.days ?? 30));
  if (
    !!input.start !== !!input.end ||
    !validDate(start) ||
    !validDate(end) ||
    start > end ||
    end > latest
  )
    throw Error(
      "Choose completed reporting dates ending yesterday or earlier.",
    );
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  if (days < 1 || days > SOCIAL_MAX_DAYS) throw Error(`Choose up to ${SOCIAL_MAX_DAYS} days.`);
  const previous = { start: shiftDay(start, -days), end: shiftDay(start, -1) };
  if (previous.start < shiftDay(latest, -89))
    throw Error(
      "Choose dates whose current and previous periods both fall within the last 90 days.",
    );
  return { current: { start, end }, previous, days, key: `${start}:${end}` };
}
export function socialDay(time: string | Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SOCIAL_REPORT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(time));
  return ["year", "month", "day"]
    .map((key) => parts.find((part) => part.type === key)!.value)
    .join("-");
}
/** Convert a Meta reporting midnight to UTC without assuming a fixed DST offset. */
export function reportingMidnight(iso: string): number {
  let time = Date.parse(`${iso}T00:00:00Z`);
  const desired = time;
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: SOCIAL_REPORT_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(time));
    const get = (key: string) =>
      Number(parts.find((part) => part.type === key)?.value);
    const local = Date.UTC(
      get("year"),
      get("month") - 1,
      get("day"),
      get("hour"),
      get("minute"),
      get("second"),
    );
    const difference = desired - local;
    time += difference;
    if (!difference) break;
  }
  return Math.floor(time / 1000);
}
export const count = (value: unknown): number | null =>
  (typeof value === "number" || typeof value === "string") &&
  String(value).trim() !== "" &&
  Number.isFinite(Number(value)) &&
  Number(value) >= 0
    ? Number(value)
    : null;
export interface SocialSeriesPoint {
  date: string;
  value: number | null;
}
export interface SocialValue {
  value: number | null;
  series: SocialSeriesPoint[];
  reason?: string;
}
export interface SocialMetric {
  key: string;
  label: string;
  definition: string;
  current: Partial<Record<SocialMode, SocialValue>>;
  previous: Partial<Record<SocialMode, SocialValue>>;
}
export interface SocialOverview {
  version: 1;
  propertyId: string;
  sourceVersion: string;
  platform: SocialPlatform;
  range: SocialRange;
  fetchedAt: string;
  metrics: SocialMetric[];
  followers: number | null;
  pageLikes: number | null;
  availableModes: SocialMode[];
  audienceHistory: { day: string; followers: number }[];
  warnings: string[];
}
export interface SocialContent {
  id: string;
  platform: SocialPlatform;
  caption: string;
  format: SocialFormat;
  publishedAt: string;
  permalink: string | null;
  thumbnail: string | null;
  topic: string;
  observedAt: string;
  metrics: {
    views: number | null;
    reach: number | null;
    likes: number | null;
    comments: number | null;
    shares: number | null;
    saves: number | null;
    clicks: number | null;
    interactions: number | null;
    replies?: number | null;
    linkClicks?: number | null;
    follows?: number | null;
    profileVisits?: number | null;
  };
  previous?: { observedAt: string; metrics: SocialContent["metrics"] };
}
export interface SocialContentPage {
  items: SocialContent[];
  next: string | null;
  fetchedAt: string;
  scope: "published-period" | "active-stories";
  partial: boolean;
  warnings: string[];
}
export interface SocialRecommendation {
  title: string;
  observation: string;
  suggestion: string;
  sample: number;
}
export function socialChange(
  current: number | null | undefined,
  previous: number | null | undefined,
): { label: string; tone: "positive" | "negative" | "neutral" } {
  if (current == null || previous == null)
    return { label: "No comparison", tone: "neutral" };
  if (previous === 0)
    return {
      label: current === 0 ? "No change" : "No baseline",
      tone: "neutral",
    };
  const value = Math.round((current / previous - 1) * 1000) / 10;
  return {
    label: `${value > 0 ? "+" : value < 0 ? "−" : ""}${new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(Math.abs(value))}%`,
    tone: value > 0 ? "positive" : value < 0 ? "negative" : "neutral",
  };
}
export function interactionRate(item: SocialContent): number | null {
  return item.metrics.interactions != null &&
    item.metrics.reach != null &&
    item.metrics.reach > 0
    ? (item.metrics.interactions / item.metrics.reach) * 100
    : null;
}
export function contentScore(
  item: SocialContent,
  goal: SocialGoal,
): number | null {
  return goal === "discovery"
    ? item.metrics.reach
    : goal === "engagement"
      ? interactionRate(item)
      : item.metrics.clicks;
}
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
/** Suggestions use observed associations, comparable age/format cohorts and explicit sample sizes. */
export function socialRecommendations(
  items: SocialContent[],
  goal: SocialGoal,
): SocialRecommendation[] {
  const groups = new Map<
    string,
    {
      topic: string;
      format: string;
      age: string;
      platform: SocialPlatform;
      values: number[];
    }
  >();
  for (const item of items) {
    const ageHours =
      (Date.parse(item.observedAt) - Date.parse(item.publishedAt)) / 3600000;
    if (ageHours < 24 || !item.topic || item.format === "STORY") continue;
    const age =
        ageHours <= 72
          ? "1–3 days"
          : ageHours <= 168
            ? "4–7 days"
            : ageHours <= 720
              ? "8–30 days"
              : "over 30 days",
      value = contentScore(item, goal);
    if (value == null) continue;
    const key = JSON.stringify([
      item.platform,
      item.topic.toLowerCase(),
      item.format,
      age,
    ]);
    const group = groups.get(key) ?? {
      topic: item.topic,
      format: item.format,
      age,
      platform: item.platform,
      values: [],
    };
    group.values.push(value);
    groups.set(key, group);
  }
  const ready = [...groups.values()].filter(
      (group) => group.values.length >= 3,
    ),
    result: SocialRecommendation[] = [];
  for (const group of ready) {
    const peers = ready.filter(
      (peer) =>
        peer !== group &&
        peer.platform === group.platform &&
        peer.format === group.format &&
        peer.age === group.age,
    );
    if (!peers.length) continue;
    const own = median(group.values),
      baseline = median(peers.flatMap((peer) => peer.values));
    if (baseline <= 0 || own / baseline < 1.2) continue;
    result.push({
      title: `Try another ${group.topic.toLowerCase()} ${group.format.toLowerCase()}`,
      observation: `${group.values.length} ${group.topic} posts had a ${((own / baseline - 1) * 100).toFixed(0)}% higher median ${goal === "engagement" ? "interaction rate" : goal === "enquiries" ? "post-click count" : group.platform === "facebook" ? "unique viewers" : "reach"} than ${peers.reduce((total, peer) => total + peer.values.length, 0)} posts of other themes with the same format and age band (${group.age}).`,
      suggestion:
        "Test another post on this theme and compare after a similar amount of time. This is an observed pattern, not proof that the theme caused the result.",
      sample:
        group.values.length +
        peers.reduce((total, peer) => total + peer.values.length, 0),
    });
  }
  return result.sort((a, b) => b.sample - a.sample).slice(0, 3);
}
