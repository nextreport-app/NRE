import { z } from "zod";
import { configSchema, reportPeriods, snapshotFresh } from "../crm-sync/model";
import type { RevenueSnapshot } from "../crm-sync/model";
import { dateSchema } from "../experiments/model";
import type { Source } from "./model";

type SavedCrm = { provider: string; version: number; configJson: string | null; snapshotJson: string | null; lastError: string | null };
type ClientBinding = { id: string; currency: string; timezone: string; metaAdAccountId: string | null };
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const amount = z.number().finite().nonnegative().max(1e14);
const period = z.object({ start: dateSchema, end: dateSchema }).refine(p => p.start <= p.end);
export const savedSnapshot = z.object({
  version: z.literal(1), sourceVersion: count, provider: z.enum(["hubspot", "zoho", "ghl"]),
  checkedAt: z.string().datetime(), currency: z.string(), timezone: z.string(), metaAccountId: z.string().nullable(),
  period, maturePeriod: period.nullable(), maturityDays: count, sourceRows: count,
  duplicates: count, outsidePeriod: count, immature: count, unattributed: count, metaStatus: z.string(),
  campaigns: z.array(z.object({
    campaignId: z.string().nullable(), name: z.string(),
    match: z.enum(["matched", "unmatched", "unattributed", "no-crm-records"]),
    matureRecords: count, immatureRecords: count,
    leads: count.nullable(), qualified: count.nullable(), customers: count.nullable(), value: amount.nullable(),
    spend: amount.nullable(), costPerQualified: amount.nullable(), costPerCustomer: amount.nullable(), valuePerSpend: amount.nullable(),
  })).max(5500),
});

/** Only aggregate, current, fully bound evidence leaves this adapter. It never syncs a provider. */
export function crmCompassSource(saved: SavedCrm | null, client: ClientBinding, days: 7 | 30, now: Date): Source {
  const source: Source = {
    id: "crm", name: "Leads & revenue", href: `/performance/revenue?client=${encodeURIComponent(client.id)}`,
    status: "missing", checkedAt: null, timezone: client.timezone, current: null, previous: null,
    note: "Connect a CRM, map campaign IDs and outcome dates, then sync saved sales evidence.", metrics: [],
  };
  if (!saved) return source;
  source.status = "partial";
  source.note = "Confirm the CRM mapping and sync this period before using sales evidence.";
  try {
    const config = configSchema.parse(JSON.parse(saved.configJson ?? "null"));
    const snapshot = savedSnapshot.parse(JSON.parse(saved.snapshotJson ?? "null")) as RevenueSnapshot;
    if (snapshot.sourceVersion !== saved.version || snapshot.provider !== saved.provider || config.mapping.provider !== saved.provider ||
        snapshot.currency !== client.currency || config.mapping.currency !== client.currency || snapshot.timezone !== client.timezone ||
        snapshot.metaAccountId !== (client.metaAdAccountId?.replace(/^act_/, "") ?? null)) {
      source.note = "The CRM mapping, account, currency or timezone changed. Sync again; previous evidence is withheld.";
      return source;
    }
    // CRM acquisition cohorts use their own saved window, not a forced marketing range.
    const expected = reportPeriods(config.days, config.maturityDays, client.timezone, now);
    source.checkedAt = snapshot.checkedAt;
    source.current = snapshot.maturePeriod ? { startIso: snapshot.maturePeriod.start, endIso: snapshot.maturePeriod.end } : null;
    if (!snapshotFresh(snapshot, saved.version, saved.lastError, now) || snapshot.maturityDays !== config.maturityDays ||
        snapshot.period.start !== expected.period.start || snapshot.period.end !== expected.period.end ||
        snapshot.maturePeriod?.start !== expected.maturePeriod?.start || snapshot.maturePeriod?.end !== expected.maturePeriod?.end) {
      source.status = "stale";
      source.note = "Sync Leads & revenue again. Sales evidence must match the current saved cohort window and outcome lag.";
      return source;
    }
    const rows = snapshot.campaigns.filter(c => c.matureRecords > 0);
    if (!rows.length || !snapshot.maturePeriod) {
      source.note = "No mature acquisition records are available. Recent leads may still be inside the outcome waiting period.";
      return source;
    }
    if (rows.some(c => (c.leads !== null && c.qualified !== null && c.qualified > c.leads) ||
      (c.customers !== null && ((c.qualified !== null && c.customers > c.qualified) || (c.leads !== null && c.customers > c.leads))))) return source;
    // Unknown fields stay unknown; never sum a partial subset and label it a complete funnel.
    const total = (key: "leads" | "qualified" | "customers" | "value") => rows.every(c => c[key] !== null)
      ? rows.reduce((n, c) => n + c[key]!, 0) : null;
    source.metrics = [
      { label: "Qualified leads", current: total("qualified"), previous: null },
      { label: "Won customers", current: total("customers"), previous: null },
      { label: "Recorded won value", current: total("value"), previous: null, unit: "money" },
      { label: "CRM acquisition leads", current: total("leads"), previous: null },
    ];
    if (source.metrics.some(m => m.current !== null && (!Number.isFinite(m.current) || m.current > 1e14))) {
      source.metrics = [];
      return source;
    }
    source.status = "ready";
    source.note = `Saved ${saved.provider} data uses a ${config.days}-day acquisition window and ${snapshot.maturityDays}-day outcome lag.${config.days !== days ? ` The marketing comparison is ${days} days; these are separate windows.` : ""} ${snapshot.immature} recent records are still maturing; ${snapshot.unattributed} records have no campaign ID. CRM totals include unmatched records and are not attributed Meta sales. No prior-cohort comparison is available.`;
    return source;
  } catch { return source; }
}
