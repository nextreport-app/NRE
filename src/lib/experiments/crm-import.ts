import Papa from "papaparse";
import { crmMappingSchema, type CrmMapping } from "./crm-mapping";
import {
  validateImportContext,
  shiftedDate,
  type CohortImportContext,
} from "./cohort-import";
import { dateSchema, outcomesSchema, type Outcomes } from "./model";
export const MAX_CRM_BYTES = 2 * 1024 * 1024,
  MAX_CRM_ROWS = 10000;
export interface CrmFile {
  headers: string[];
  rows: string[][];
}
export interface CrmPreview {
  context: CohortImportContext;
  mapping: CrmMapping;
  totals: Outcomes;
  counts: {
    rows: number;
    duplicates: number;
    conflicts: number;
    unattributed: number;
    otherCampaign: number;
    outsidePeriod: number;
    immature: number;
    matched: number;
  };
  issues: { row: number; message: string }[];
  issueCount: number;
  unknownStages: string[];
  canApply: boolean;
}
const fail = (message: string): never => {
  throw Error(message);
};
export function readCrmFile(csv: string): CrmFile {
  if (new TextEncoder().encode(csv).length > MAX_CRM_BYTES)
    fail("Use a CSV no larger than 2 MB and 10,000 rows.");
  const parsed = Papa.parse<string[]>(csv.replace(/^\uFEFF/, ""), {
    skipEmptyLines: "greedy",
  });
  if (parsed.errors.length || parsed.data.length < 2)
    fail("Upload a readable CSV with headers and at least one record.");
  const headers = parsed.data[0].map((v) => v.trim());
  if (
    headers.length > 100 ||
    headers.some((h) => !h || h.length > 200) ||
    new Set(headers).size !== headers.length
  )
    fail("Use unique, nonempty column headers, at most 100 columns.");
  const rows = parsed.data.slice(1);
  if (
    rows.length > MAX_CRM_ROWS ||
    rows.some((row) => row.length !== headers.length)
  )
    fail("Check the column count and the 10,000-row limit.");
  return { headers, rows };
}
export function suggestCrmColumns(headers: string[]) {
  const find = (aliases: string[]) =>
    headers.find((h) =>
      aliases.includes(h.toLowerCase().replace(/[^a-z0-9]/g, "")),
    ) ?? null;
  return {
    id: find(["recordid", "leadid", "contactid", "id"]),
    acquired: find(["createdtime", "createdate", "dateadded", "createdat"]),
    campaign: find(["campaignid", "utmcampaignid", "sourcecampaignid"]),
    stage: find(["leadstatus", "lifecyclestage", "status", "stage"]),
    qualified: find(["firstqualifiedat", "qualifiedat", "qualifieddate"]),
    won: find(["firstwonat", "wonat", "wondate"]),
    revenue: find(["revenueatwon", "amountatwon", "wonamount"]),
    currency: find(["currency", "currencycode"]),
  };
}
interface Stamp {
  day: string;
  instant?: number;
}
function stamp(value: string, format: CrmMapping["dateFormat"]): Stamp | null {
  if (!value) return null;
  if (dateSchema.safeParse(value).success) return { day: value };
  if (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})$/.test(
      value,
    )
  ) {
    if (
      !dateSchema.safeParse(value.slice(0, 10)).success ||
      !Number.isFinite(Date.parse(value))
    )
      throw Error("Use real dates and explicit timestamp offsets.");
    return {
      day: new Date(value).toISOString().slice(0, 10),
      instant: Date.parse(value),
    };
  }
  if (
    format === "utc" &&
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?$/.test(value)
  )
    return stamp(value.replace(" ", "T") + "Z", "iso");
  if (format === "mdy" || format === "dmy") {
    const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
    if (match) {
      const day = +(format === "dmy" ? match[1] : match[2]),
        month = +(format === "dmy" ? match[2] : match[1]);
      const iso = `${match[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      if (dateSchema.safeParse(iso).success) return { day: iso };
    }
  }
  throw Error(
    "Date format is ambiguous or invalid. Use the selected format or ISO timestamps with offsets.",
  );
}
function before(a: Stamp, b: Stamp) {
  return (
    a.day < b.day ||
    (a.day === b.day &&
      a.instant !== undefined &&
      b.instant !== undefined &&
      a.instant < b.instant)
  );
}
export function previewCrm(
  file: CrmFile,
  input: CrmMapping,
  contextInput: CohortImportContext,
  now = new Date(),
): CrmPreview {
  const mapping = crmMappingSchema.parse(input),
    context = validateImportContext(contextInput);
  if (mapping.currency !== context.currency)
    fail("The mapping currency differs from this experiment.");
  for (const column of Object.values(mapping.columns))
    if (column && !file.headers.includes(column))
      fail(
        "A mapped column is absent from this export. Restore the saved export fields.",
      );
  const indexes = Object.fromEntries(
    Object.entries(mapping.columns).map(([k, column]) => [
      k,
      column === null ? -1 : file.headers.indexOf(column),
    ]),
  );
  const get = (row: string[], key: keyof CrmMapping["columns"]) =>
    indexes[key] < 0 ? "" : row[indexes[key]].trim();
  const counts = {
      rows: file.rows.length,
      duplicates: 0,
      conflicts: 0,
      unattributed: 0,
      otherCampaign: 0,
      outsidePeriod: 0,
      immature: 0,
      matched: 0,
    },
    issues: { row: number; message: string }[] = [],
    unknownStages = new Set<string>();
  let issueCount = 0;
  const issue = (row: number, message: string) => {
    issueCount++;
    if (issues.length < 20) issues.push({ row, message });
  };
  const records = new Map<
    string,
    { row: string[]; line: number; fingerprint: string; conflict: boolean }
  >();
  for (let i = 0; i < file.rows.length; i++) {
    const row = file.rows[i],
      id = get(row, "id"),
      campaign = get(row, "campaign");
    if (!id || !/^[A-Za-z0-9][A-Za-z0-9:_-]{0,199}$/.test(id)) {
      if (campaign === mapping.campaignId)
        issue(
          i + 2,
          "A selected record has no valid stable CRM ID. Do not use names, email or phone for deduplication.",
        );
      else if (!campaign) counts.unattributed++;
      else counts.otherCampaign++;
      continue;
    }
    const fingerprint = JSON.stringify(
        Object.keys(mapping.columns).map((key) =>
          get(row, key as keyof CrmMapping["columns"]),
        ),
      ),
      old = records.get(id);
    if (old) {
      if (old.fingerprint === fingerprint) counts.duplicates++;
      else if (!old.conflict) {
        old.conflict = true;
        counts.conflicts++;
        issue(
          i + 2,
          "This CRM ID has conflicting mapped values. Resolve duplicate snapshots or deal line items in the source.",
        );
      }
      continue;
    }
    records.set(id, { row, line: i + 2, fingerprint, conflict: false });
  }
  let qualified = 0,
    customers = 0,
    revenueCents = 0,
    revenueKnown = !!mapping.columns.revenue;
  const today = now.toISOString().slice(0, 10);
  for (const { row, line, conflict } of records.values()) {
    if (conflict) continue;
    const campaign = get(row, "campaign");
    if (!campaign) {
      counts.unattributed++;
      continue;
    }
    if (campaign !== mapping.campaignId) {
      counts.otherCampaign++;
      continue;
    }
    try {
      const acquired = stamp(get(row, "acquired"), mapping.dateFormat);
      if (!acquired) throw Error("The acquisition date is missing.");
      if (
        acquired.day < context.period.start ||
        acquired.day > context.period.end
      ) {
        counts.outsidePeriod++;
        continue;
      }
      const cutoff = shiftedDate(acquired.day, context.maturityDays);
      if (cutoff >= today) {
        counts.immature++;
        continue;
      }
      const stage = get(row, "stage");
      if (!Object.hasOwn(mapping.stages, stage)) {
        unknownStages.add(stage || "(blank)");
        throw Error("A current stage has no classification in this mapping.");
      }
      const classification = mapping.stages[stage],
        q = stamp(get(row, "qualified"), mapping.dateFormat),
        w = stamp(get(row, "won"), mapping.dateFormat);
      if (
        mapping.unit === "lead" &&
        (classification === "qualified" || classification === "won") &&
        !q
      )
        throw Error(
          "Qualified/won stage needs the first-qualified timestamp; current status cannot establish timing.",
        );
      if (classification === "won" && !w)
        throw Error(
          "Won stage needs the first-won timestamp; current status cannot establish timing.",
        );
      if (
        (q && before(q, acquired)) ||
        (w && before(w, acquired)) ||
        (q && w && before(w, q))
      )
        throw Error(
          "Milestone order is inconsistent with acquisition and qualification.",
        );
      if ((q && q.day > today) || (w && w.day > today))
        throw Error("A milestone is in the future.");
      if (mapping.unit === "lead" && w && !q)
        throw Error("A won lead is missing its first-qualified timestamp.");
      const qualifiedInWindow = !!q && q.day <= cutoff,
        wonInWindow = !!w && w.day <= cutoff;
      let amount: number | null = null;
      if (wonInWindow && mapping.columns.revenue) {
        const raw = get(row, "revenue");
        if (get(row, "currency") !== mapping.currency)
          throw Error(
            "A won record has missing/mixed currency. No automatic currency conversion is performed.",
          );
        if (raw === "") revenueKnown = false;
        else {
          if (!/^\d+(\.\d{1,2})?$/.test(raw))
            throw Error(
              "Won revenue must be a plain nonnegative amount, with up to two decimals.",
            );
          amount = Number(raw);
          if (!Number.isFinite(amount) || amount > 1e12)
            throw Error("Won revenue exceeds the supported amount.");
        }
      }
      counts.matched++;
      if (qualifiedInWindow) qualified++;
      if (wonInWindow) {
        customers++;
        if (amount !== null) revenueCents += Math.round(amount * 100);
      }
    } catch (e) {
      issue(
        line,
        e instanceof Error ? e.message : "Check mapped record values.",
      );
    }
  }
  const totals: Outcomes = {
    leads: mapping.unit === "lead" ? counts.matched : null,
    qualified: mapping.unit === "lead" ? qualified : null,
    customers,
    spend: null,
    revenue: revenueKnown ? revenueCents / 100 : null,
  };
  const checked = outcomesSchema.safeParse(totals);
  if (!checked.success || !Number.isSafeInteger(revenueCents))
    issue(0, "Combined outcomes exceed supported or consistent cohort counts.");
  const entireWindowMature =
    shiftedDate(context.period.end, context.maturityDays) < today;
  return {
    context,
    mapping,
    totals,
    counts,
    issues,
    issueCount,
    unknownStages: [...unknownStages].slice(0, 100),
    canApply:
      issueCount === 0 &&
      counts.conflicts === 0 &&
      counts.matched > 0 &&
      counts.immature === 0 &&
      entireWindowMature,
  };
}
