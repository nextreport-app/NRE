import type {
  CrmConfig,
  CrmField,
  RevenueSnapshot,
  CampaignOutcome,
} from "./model";
import { calendarDay, reportPeriods } from "./model";
import type { CrmRecord } from "./provider";
import { ServiceError } from "../service-error";
import { previewCrm } from "../experiments/crm-import";
const idPattern = /^[A-Za-z0-9][A-Za-z0-9:_-]{0,199}$/;
function valueDay(
  value: string,
  kind: CrmField["kind"],
  timezone: string,
): string {
  if (!value) return "";
  if (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + "T12:00Z")) &&
    new Date(value + "T12:00Z").toISOString().slice(0, 10) === value
  )
    return value;
  let instant: number;
  if (["date", "datetime"].includes(kind) && /^\d{12,13}$/.test(value))
    instant = Number(value);
  else if (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/.test(
      value,
    )
  ) {
    const day = value.slice(0, 10);
    if (
      !Number.isFinite(Date.parse(day + "T12:00Z")) ||
      new Date(day + "T12:00Z").toISOString().slice(0, 10) !== day
    )
      throw new ServiceError("A mapped CRM calendar date is invalid.");
    instant = Date.parse(value);
  } else
    throw new ServiceError(
      "A mapped CRM date has no unambiguous calendar/offset value. Check the milestone properties.",
    );
  if (
    !Number.isFinite(instant) ||
    !/^\d{4}-\d{2}-\d{2}/.test(new Date(instant).toISOString())
  )
    throw new ServiceError("A mapped CRM date is invalid.");
  return kind === "date"
    ? new Date(instant).toISOString().slice(0, 10)
    : calendarDay(new Date(instant), timezone);
}
export function validateConfigFields(
  config: CrmConfig,
  fields: CrmField[],
  provider: string,
  currency: string,
) {
  if (
    config.mapping.provider !== provider ||
    config.mapping.currency !== currency
  )
    throw new ServiceError(
      "The CRM provider/currency does not match this client.",
    );
  const map = new Map(fields.map((f) => [f.id, f]));
  for (const name of Object.values(config.mapping.columns))
    if (name && !map.has(name))
      throw new ServiceError(
        "A mapped property is not available in this CRM source.",
      );
  const stage = map.get(config.mapping.columns.stage);
  if (stage?.kind !== "enum")
    throw new ServiceError("Choose a single-select lifecycle stage property.");
  if (stage.options.some((o) => !Object.hasOwn(config.mapping.stages, o.value)))
    throw new ServiceError(
      "Classify every available stage value, including stages not yet used.",
    );
}
export function buildRevenueReport(
  records: CrmRecord[],
  config: CrmConfig,
  fields: CrmField[],
  meta: {
    provider: RevenueSnapshot["provider"];
    version: number;
    currency: string;
    timezone: string;
    accountId: string | null;
  },
  now = new Date(),
): RevenueSnapshot {
  const { period, maturePeriod, today } = reportPeriods(
      config.days,
      config.maturityDays,
      meta.timezone,
      now,
    ),
    fieldMap = new Map(fields.map((f) => [f.id, f])),
    m = config.mapping;
  const selected = [
      ...new Set(
        Object.values(m.columns).filter((v): v is string => v !== null),
      ),
    ],
    headers = selected;
  const normalized = records.map((record) => {
    const values: Record<string, string> = {
      ...record.values,
      __crm_record_id: record.id,
      __crm_created_at: valueDay(record.created, "datetime", meta.timezone),
      __crm_currency: meta.currency,
    };
    if (!values[m.columns.stage]) values[m.columns.stage] = "__crm_no_stage";
    if (
      maturePeriod &&
      values.__crm_created_at >= maturePeriod.start &&
      values.__crm_created_at <= maturePeriod.end
    )
      for (const key of [m.columns.qualified, m.columns.won])
        if (key)
          values[key] = valueDay(
            values[key] ?? "",
            fieldMap.get(key)?.kind ?? "text",
            meta.timezone,
          );
    return selected.map((key) => values[key] ?? "");
  });
  // One global identity pass prevents a duplicate ID being counted in two campaigns.
  const idIndex = headers.indexOf("__crm_record_id"),
    createdIndex = headers.indexOf("__crm_created_at"),
    campaignIndex = headers.indexOf(m.columns.campaign),
    seen = new Map<string, string>();
  let duplicates = 0;
  const unique: string[][] = [];
  for (const row of normalized) {
    const fingerprint = JSON.stringify(row),
      old = seen.get(row[idIndex]);
    if (old) {
      if (old !== fingerprint)
        throw new ServiceError(
          "Conflicting CRM records share one ID. Resolve source duplicates; the prior snapshot was kept.",
          422,
        );
      duplicates++;
      continue;
    }
    seen.set(row[idIndex], fingerprint);
    unique.push(row);
  }
  const groups = new Map<
    string,
    { campaignId: string | null; rows: string[][]; immature: number }
  >();
  let outsidePeriod = 0,
    immature = 0,
    unattributed = 0;
  for (const row of unique) {
    const day = row[createdIndex];
    if (day < period.start || day > period.end) {
      outsidePeriod++;
      continue;
    }
    const raw = row[campaignIndex],
      campaignId = idPattern.test(raw) ? raw : null,
      key = campaignId === null ? "none" : `id:${campaignId}`;
    if (campaignId === null) unattributed++;
    const group = groups.get(key) ?? { campaignId, rows: [], immature: 0 };
    if (!maturePeriod || day > maturePeriod.end) {
      group.immature++;
      immature++;
    } else group.rows.push(row);
    groups.set(key, group);
  }
  if (groups.size > 500)
    throw new ServiceError(
      "Too many campaign/source IDs to reconcile safely. Check the campaign ID property.",
      422,
    );
  const campaigns: CampaignOutcome[] = [];
  for (const group of groups.values()) {
    let outcomes: {
      leads: number | null;
      qualified: number | null;
      customers: number | null;
      revenue: number | null;
    } | null = null;
    if (group.rows.length && maturePeriod) {
      const matching = group.rows.map((row) =>
        row.map((v, i) =>
          i === campaignIndex ? (group.campaignId ?? "unattributed") : v,
        ),
      );
      const preview = previewCrm(
        { headers, rows: matching },
        { ...m, campaignId: group.campaignId ?? "unattributed" },
        {
          period: maturePeriod,
          scope: "CRM campaign acquisition cohorts",
          currency: meta.currency,
          maturityDays: config.maturityDays,
        },
        new Date(today + "T12:00Z"),
      );
      if (!preview.canApply)
        throw new ServiceError(
          "CRM lifecycle data is incomplete or inconsistent. Check stage definitions, milestone order and currency; no partial snapshot was saved.",
          422,
        );
      outcomes = preview.totals;
    }
    campaigns.push({
      campaignId: group.campaignId,
      name: group.campaignId ?? "Unattributed CRM records",
      match: group.campaignId === null ? "unattributed" : "unmatched",
      matureRecords: group.rows.length,
      immatureRecords: group.immature,
      leads: outcomes?.leads ?? null,
      qualified: outcomes?.qualified ?? null,
      customers: outcomes?.customers ?? null,
      value: outcomes?.revenue ?? null,
      spend: null,
      costPerQualified: null,
      costPerCustomer: null,
      valuePerSpend: null,
    });
  }
  return {
    version: 1,
    sourceVersion: meta.version,
    provider: meta.provider,
    checkedAt: now.toISOString(),
    currency: meta.currency,
    timezone: meta.timezone,
    metaAccountId: meta.accountId,
    period,
    maturePeriod,
    maturityDays: config.maturityDays,
    sourceRows: records.length,
    duplicates,
    outsidePeriod,
    immature,
    unattributed,
    metaStatus: "Meta spend is not connected for this snapshot.",
    campaigns: campaigns.sort(
      (a, b) =>
        b.matureRecords - a.matureRecords ||
        (a.campaignId ?? "").localeCompare(b.campaignId ?? ""),
    ),
  };
}
export function applyCampaignSpend(
  snapshot: RevenueSnapshot,
  costs: Map<string, { name: string; spend: number }>,
): RevenueSnapshot {
  const campaigns = snapshot.campaigns.map((row) => {
    const cost = row.campaignId ? costs.get(row.campaignId) : undefined;
    if (!cost) return row;
    return {
      ...row,
      name: cost.name,
      match: "matched" as const,
      spend: cost.spend,
      costPerQualified:
        row.qualified !== null && row.qualified > 0
          ? cost.spend / row.qualified
          : null,
      costPerCustomer:
        row.customers !== null && row.customers > 0
          ? cost.spend / row.customers
          : null,
      valuePerSpend:
        row.value !== null && cost.spend > 0 ? row.value / cost.spend : null,
    };
  });
  const ids = new Set(campaigns.map((c) => c.campaignId));
  for (const [id, cost] of costs)
    if (!ids.has(id) && cost.spend > 0)
      campaigns.push({
        campaignId: id,
        name: cost.name,
        match: "no-crm-records",
        matureRecords: 0,
        immatureRecords: 0,
        leads: null,
        qualified: null,
        customers: null,
        value: null,
        spend: cost.spend,
        costPerQualified: null,
        costPerCustomer: null,
        valuePerSpend: null,
      });
  return {
    ...snapshot,
    metaStatus:
      "Meta spend matched by exact campaign ID for the mature acquisition window, currency and reporting timezone.",
    campaigns,
  };
}
