import { z } from "zod";
import { crmMappingSchema } from "../experiments/crm-mapping";
export const providerSchema = z.enum(["hubspot", "zoho", "ghl"]);
export type Provider = z.infer<typeof providerSchema>;
export const credentialsSchema = z.discriminatedUnion("provider", [
  z
    .object({
      provider: z.literal("hubspot"),
      token: z.string().trim().min(10).max(2000),
    })
    .strict(),
  z
    .object({
      provider: z.literal("ghl"),
      token: z.string().trim().min(10).max(2000),
      locationId: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
    })
    .strict(),
  z
    .object({
      provider: z.literal("zoho"),
      region: z.enum(["us", "eu", "in", "au", "ca", "jp", "sa", "cn"]),
      clientId: z.string().trim().min(5).max(300),
      clientSecret: z.string().trim().min(10).max(1000),
      refreshToken: z.string().trim().min(10).max(2000),
    })
    .strict(),
]);
export type Credentials = z.infer<typeof credentialsSchema>;
export interface CrmField {
  id: string;
  label: string;
  kind: "text" | "date" | "datetime" | "number" | "enum";
  options: { value: string; label: string }[];
}
export const configSchema = z
  .object({
    mapping: crmMappingSchema,
    days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
    maturityDays: z.number().int().min(0).max(365),
    fixedCurrency: z.boolean(),
    autoSync: z.boolean(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.mapping.columns.id !== "__crm_record_id" ||
      value.mapping.columns.acquired !== "__crm_created_at" ||
      value.mapping.campaignId !== "all-campaigns" ||
      value.mapping.dateFormat !== "iso"
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Use the source’s fixed acquisition ID/date and all-campaign mapping.",
      });
    if (
      value.mapping.columns.currency === "__crm_currency" &&
      !value.fixedCurrency
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Confirm that all CRM amounts already use the report currency.",
      });
  });
export type CrmConfig = z.infer<typeof configSchema>;
export const crmActionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("refresh-fields"),
      version: z.number().int().min(1),
    })
    .strict(),
  z
    .object({
      action: z.literal("connect"),
      credentials: credentialsSchema,
      version: z.number().int().min(1).nullable(),
    })
    .strict(),
  z
    .object({
      action: z.literal("configure"),
      version: z.number().int().min(1),
      config: configSchema,
    })
    .strict(),
  z
    .object({ action: z.literal("sync"), version: z.number().int().min(1) })
    .strict(),
  z
    .object({
      action: z.literal("disconnect"),
      version: z.number().int().min(1),
    })
    .strict(),
]);
export interface CampaignOutcome {
  campaignId: string | null;
  name: string;
  match: "matched" | "unmatched" | "unattributed" | "no-crm-records";
  matureRecords: number;
  immatureRecords: number;
  leads: number | null;
  qualified: number | null;
  customers: number | null;
  value: number | null;
  spend: number | null;
  costPerQualified: number | null;
  costPerCustomer: number | null;
  valuePerSpend: number | null;
}
export interface RevenueSnapshot {
  version: 1;
  sourceVersion: number;
  provider: Provider;
  checkedAt: string;
  currency: string;
  timezone: string;
  metaAccountId: string | null;
  period: { start: string; end: string };
  maturePeriod: { start: string; end: string } | null;
  maturityDays: number;
  sourceRows: number;
  duplicates: number;
  outsidePeriod: number;
  immature: number;
  unattributed: number;
  metaStatus: string;
  campaigns: CampaignOutcome[];
}
export function calendarDay(now: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now),
    get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
export function moveDay(day: string, days: number) {
  return new Date(Date.parse(day + "T12:00Z") + days * 86400000)
    .toISOString()
    .slice(0, 10);
}
export function reportPeriods(
  days: number,
  lag: number,
  timezone: string,
  now: Date,
) {
  const today = calendarDay(now, timezone),
    end = moveDay(today, -1),
    start = moveDay(end, 1 - days),
    matureEnd = moveDay(today, -lag - 1);
  return {
    period: { start, end },
    maturePeriod:
      start <= matureEnd
        ? { start, end: matureEnd < end ? matureEnd : end }
        : null,
    today,
  };
}
export function snapshotFresh(
  snapshot: RevenueSnapshot | null,
  sourceVersion: number,
  lastError: string | null,
  now = new Date(),
) {
  const recent = (
    !!snapshot &&
    snapshot.sourceVersion === sourceVersion &&
    !lastError &&
    Date.parse(snapshot.checkedAt) <= +now &&
    +now - Date.parse(snapshot.checkedAt) < 26 * 3600000
  );
  if (!recent || !snapshot) return false;
  try {
    const days = (Date.parse(snapshot.period.end) - Date.parse(snapshot.period.start)) / 86400000 + 1;
    if (![7, 30, 90].includes(days)) return false;
    const expected = reportPeriods(days, snapshot.maturityDays, snapshot.timezone, now);
    return snapshot.period.start === expected.period.start && snapshot.period.end === expected.period.end &&
      snapshot.maturePeriod?.start === expected.maturePeriod?.start && snapshot.maturePeriod?.end === expected.maturePeriod?.end;
  } catch { return false; }
}
