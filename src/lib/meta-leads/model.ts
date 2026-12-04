import { z } from "zod";
import Papa from "papaparse";
const id = z.string().regex(/^\d+$/).max(40);
export const rangeSchema = z
  .object({ start: z.string(), end: z.string() })
  .strict()
  .superRefine((p, ctx) => {
    const valid = (s: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(s) &&
      Number.isFinite(Date.parse(s + "T00:00Z")) &&
      new Date(s + "T00:00Z").toISOString().slice(0, 10) === s;
    if (
      !valid(p.start) ||
      !valid(p.end) ||
      p.end < p.start ||
      (Date.parse(p.end) - Date.parse(p.start)) / 86400000 >= 90
    )
      ctx.addIssue({
        code: "custom",
        message: "Choose a valid range of up to 90 UTC days.",
      });
  });
const base = { accountId: id };
export const inputSchema = z.discriminatedUnion("action", [
  z.object({ ...base, action: z.literal("campaigns") }).strict(),
  z.object({ ...base, action: z.literal("forms"), campaignId: id }).strict(),
  ...(["leads", "export"] as const).map((action) =>
    z
      .object({
        ...base,
        action: z.literal(action),
        campaignId: id,
        pageId: id,
        formId: id,
        range: rangeSchema,
        after: z
          .string()
          .min(1)
          .max(2048)
          .regex(/^[\w=+\/-]+$/)
          .optional(),
      })
      .strict(),
  ),
]);
export interface LeadCampaign {
  id: string;
  name: string;
}
export interface LeadForm {
  id: string;
  name: string;
  pageId: string;
  pageName: string;
  status: string;
}
export interface LeadRecord {
  id: string;
  createdTime: string;
  adId: string;
  adName: string;
  campaignId: string;
  campaignName: string;
  formId: string;
  answers: Record<string, string[]>;
}
export interface LeadPage {
  leads: LeadRecord[];
  after: string | null;
  filtered: boolean;
}
export const MAX_EXPORT_LEADS = 5000;
export function validateLeadRange(
  range: { start: string; end: string },
  now = new Date(),
) {
  const value = rangeSchema.parse(range),
    today = now.toISOString().slice(0, 10),
    oldest = new Date(Date.parse(today) - 89 * 86400000)
      .toISOString()
      .slice(0, 10);
  if (value.end > today || value.start < oldest)
    throw new Error(
      "Choose dates within the most recent 90 UTC calendar days. Meta may retain fewer available submissions.",
    );
  return value;
}
export function leadCsv(
  leads: LeadRecord[],
  meta: { start: string; end: string },
) {
  const questions = [
    ...new Set(leads.flatMap((row) => Object.keys(row.answers))),
  ].sort();
  const columns = [
    "lead_id",
    "created_time_utc",
    "campaign_id",
    "campaign_name",
    "ad_id",
    "ad_name",
    "form_id",
    "selected_start_utc",
    "selected_end_utc",
    ...questions.map((q) => `answer:${q}`),
  ];
  const safe = (s: string) =>
    /^[\s\u0000-\u001f]*[=+\-@]/.test(s) || /^\d{16,}$/.test(s) ? `'${s}` : s;
  const data = leads.map((row) =>
    [
      row.id,
      row.createdTime,
      row.campaignId,
      row.campaignName,
      row.adId,
      row.adName,
      row.formId,
      meta.start,
      meta.end,
      ...questions.map((q) =>
        (Object.hasOwn(row.answers, q) ? row.answers[q] : []).join(" | "),
      ),
    ].map(safe),
  );
  return Papa.unparse(
    { fields: columns.map(safe), data },
    { escapeFormulae: true, newline: "\r\n" },
  );
}
