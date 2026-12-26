import { z } from "zod";
import { monthPeriod } from "@/lib/nre/report-period-selection";
import { normalizeMetaAccountId } from "@/lib/meta-client-account";
import { scheduledWizardOptionsSchema } from "@/lib/report-schedules/wizard-options";
import { metaReportSelectionSchema } from "@/lib/nre/meta-report-content/selection";
import { packForResultLabel } from "@/lib/nre/packs";
import { MAX_TOTAL_METRICS } from "@/lib/nre/metric-pagination";
import { reportTypeSchema } from "@/lib/validators/report-wizard";
import { MIN_SELECTED_METRICS } from "./constants";

const iso = z.string().regex(/^\d{4}-\d\d-\d\d$/).refine(s =>
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s);
const period = z.object({ startIso: iso, endIso: iso }).strict().refine(r => r.startIso <= r.endIso);
const campaign = z.object({
  id: z.string().regex(/^\d+$/).max(64).nullable(),
  name: z.string().min(1).max(1000),
  objective: z.string().max(256).optional(),
}).strict();
// Strict allowlist. Files, values from report rows, tokens and upload sessions never enter storage.
export const setupSchema = z.object({
  version: z.literal(1),
  clientId: z.string().min(1),
  account: z.string().regex(/^\d+$/).max(64).nullable(),
  timezone: z.string().min(1),
  currency: z.string().optional(),
  savedAt: z.number().int(),
  source: z.enum(["api","csv"]),
  period,
  compare: period.nullable(),
  reportType: reportTypeSchema.exclude(["PREVIOUS_MONTH_SUMMARY"]),
  layout: metaReportSelectionSchema.nullable(),
  anchorToSelection: z.boolean().optional(),
  months: z.number().int().positive().max(120),
  campaigns: z.array(campaign).min(1).max(2000),
  showBudget: z.boolean(),
  previous: z.boolean(),
  options: scheduledWizardOptionsSchema.omit({ selectedMetrics: true }),
  dashboard: z.object({
    metrics: z.array(z.string().min(1).max(100)).max(100).nullable(),
    hasDrilldowns: z.boolean(),
  }).strict().optional(),
}).strict().refine(v => v.source === "csv" || !!v.account)
  .refine(v => !v.dashboard || v.source === "api")
  .refine(v => v.reportType !== "COMPARISON" || !!v.compare);
export type WizardSetup = z.infer<typeof setupSchema>;
/** A whole calendar month (including this month through yesterday) has its own report layout.
 * Other dashboard windows retain the campaign metrics in the weekly layout. */
export function dashboardReportType(range: WizardSetup["period"], timezone: string, now = new Date()) {
  const month = monthPeriod(range.startIso.slice(0, 7), now, timezone);
  return range.startIso === month.startIso && range.endIso === month.endIso ? "MONTHLY" : "WEEKLY";
}

export const setupKey = (userId:string, clientId:string) =>
  "nextreport:setup:v1:" + encodeURIComponent(userId) + ":" + encodeURIComponent(clientId);
export const viewKey = (clientId:string, id:string) =>
  "nextreport:meta-view:" + encodeURIComponent(clientId) + ":" + id;

export function readSetup(storage: Storage, key: string, clientId:string, fromDashboard: boolean, now=Date.now()) {
  const raw = storage.getItem(key);
  if (!raw) return null;
  try {
    const parsed = setupSchema.safeParse(JSON.parse(raw));
    if (parsed.success && parsed.data.clientId === clientId &&
      !!parsed.data.dashboard === fromDashboard && parsed.data.savedAt <= now &&
      now - parsed.data.savedAt < (fromDashboard ? 30 * 60000 : 7 * 86400000)) return parsed.data;
  } catch { /* Ignore malformed or stale browser data. */ }
  storage.removeItem(key);
  return null;
}
export function storeSetup(storage:Storage, key:string, value:WizardSetup) {
  const raw = JSON.stringify(setupSchema.parse(value));
  if (raw.length > 500000) throw new Error("Too many choices to store on this device.");
  storage.setItem(key,raw);
}
export function setupMismatch(s:WizardSetup, context:{account?:string|null; timezone:string; currency?:string; source:string}) {
  if (s.source !== context.source) return "The import method changed.";
  if (s.source === "api" && s.account !== normalizeMetaAccountId(context.account)) return "The Meta account changed.";
  if (s.timezone !== context.timezone || (s.currency && context.currency && s.currency !== context.currency)) return "The currency or time zone changed.";
  return "";
}

/** Resolve IDs against this sync. Never substitute a different campaign with an identical name. */
export function matchCampaigns(setup: WizardSetup, available: string[], labels: Record<string,string>) {
  const names = new Set(available);
  const counts = new Map<string,number>();
  for (const name of Object.values(labels)) counts.set(name, (counts.get(name) ?? 0) + 1);
  const matches = new Map<string,WizardSetup["campaigns"][number]>();
  const missing: string[] = [], renamed: string[] = [];
  for (const row of setup.campaigns) {
    const name = setup.source === "csv" ? row.name : row.id ? labels[row.id] : undefined;
    if (!name || !names.has(name) || (counts.get(name) ?? 0) > 1 || matches.has(name)) {
      missing.push(row.name);
      continue;
    }
    if (name !== row.name) renamed.push(name);
    matches.set(name,row);
  }
  return { matches, missing, renamed };
}

export function viewMetrics<T extends {key:string; csvName:string}>(
  keys: string[], defaults: T[], available: T[], resultLabel: string,
) {
  const pack=packForResultLabel(resultLabel);
  const aliases: Record<string,string[]> = {
    cpc_link:["cpc_link_click"], results:["results",pack?.keys[3] ?? ""],
    cpr:["cost_per_result",pack?.keys[4] ?? ""], roas:["roas","purchase_roas"],
    purchase_value:["purchase_value","purchases_conversion_value"],
  };
  const pool = [...defaults,...available];
  const picked = new Map<string,T>();
  const skipped: string[] = [];
  for (const key of keys) {
    const match = pool.find(m => (aliases[key] ?? [key]).includes(m.key) ||
      (key === "results" && m.csvName.toLowerCase() === "results") ||
      (key === "cpr" && m.csvName.toLowerCase() === "cost per result"));
    if (match && picked.size < MAX_TOTAL_METRICS) picked.set(match.key,match);
    else skipped.push(key);
  }
  const count = picked.size;
  for (const metric of defaults) {
    if (picked.size >= MIN_SELECTED_METRICS) break;
    picked.set(metric.key,metric);
  }
  return {selected: [...picked.values()], skipped, added: picked.size - count};
}
