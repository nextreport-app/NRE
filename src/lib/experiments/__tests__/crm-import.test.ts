import { it, expect } from "vitest";
import Papa from "papaparse";
import { readCrmFile, previewCrm, suggestCrmColumns } from "../crm-import";
import { sameCrmMapping, crmMappingSchema } from "../crm-mapping";
import { readOutcomeRecord } from "../model";
import {
  crmMapping as mapping,
  crmContext as context,
  crmHeaders as headers,
  crmRows as rows,
} from "./crm-fixture";
const now = new Date("2026-11-15T12:00Z");
function preview(data = rows, m = mapping, c = context) {
  return previewCrm(
    readCrmFile(Papa.unparse({ fields: headers, data })),
    m,
    c,
    now,
  );
}
it("maps first milestones and preserves unknown spend without exposing contact rows", () => {
  const result = preview();
  expect(result.canApply).toBe(true);
  expect(result.totals).toEqual({
    leads: 3,
    qualified: 2,
    customers: 1,
    spend: null,
    revenue: 100.1,
  });
  expect(JSON.stringify(result)).not.toContain("ignored@example.test");
  expect(JSON.stringify(result)).not.toContain("r1");
});
it("deduplicates exact mapped records even if an ignored contact field changed", () => {
  const duplicate = [...rows[0]];
  duplicate[8] = "changed@example.test";
  expect(preview([...rows, duplicate])).toMatchObject({
    counts: { duplicates: 1, matched: 3 },
    totals: { leads: 3, revenue: 100.1 },
  });
});
it("quarantines conflicting IDs rather than choosing a convenient snapshot or multiplying revenue", () => {
  const conflict = [...rows[0]];
  conflict[6] = "200";
  const result = preview([...rows, conflict]);
  expect(result.counts.conflicts).toBe(1);
  expect(result.canApply).toBe(false);
  expect(result.totals.revenue).toBe(0);
  expect(result.issues[0].message).toContain("conflicting");
});
it("separates unattributed, other-campaign and out-of-period records", () => {
  const missing = [...rows[0]],
    foreign = [...rows[0]],
    outside = [...rows[0]];
  missing[0] = "m";
  missing[2] = "";
  foreign[0] = "f";
  foreign[2] = "999";
  outside[0] = "o";
  outside[1] = "2026-10-01";
  outside[4] = "2026-10-02";
  outside[5] = "2026-10-03";
  expect(preview([...rows, missing, foreign, outside])).toMatchObject({
    counts: { unattributed: 1, otherCampaign: 1, outsidePeriod: 1, matched: 3 },
    totals: { leads: 3, revenue: 100.1 },
  });
});
it("does not infer campaign attribution from email, name or an unrecognized ID", () => {
  expect(preview(rows, { ...mapping, campaignId: "999" }).canApply).toBe(false);
  expect(
    crmMappingSchema.safeParse({
      ...mapping,
      campaignId: "someone@example.test",
    }).success,
  ).toBe(false);
  const bad = [...rows[0]];
  bad[0] = "person@example.test";
  expect(preview([bad]).canApply).toBe(false);
});
it("uses fixed cohort cutoff rather than current stage, preserving prior qualifications after a stage change", () => {
  const late = [...rows[0]];
  late[4] = "2026-11-10";
  late[5] = "2026-11-11";
  expect(preview([late])).toMatchObject({
    totals: { leads: 1, qualified: 0, customers: 0, revenue: 0 },
    canApply: true,
  });
  const lost = [...rows[0]];
  lost[3] = "Lost";
  expect(preview([lost]).totals.qualified).toBe(1);
});
it("blocks a qualified/won current stage without required milestone dates", () => {
  for (const index of [4, 5]) {
    const bad = [...rows[0]];
    bad[index] = "";
    expect(preview([bad]).canApply).toBe(false);
  }
});
it("rejects contradictory milestone order and impossible dates", () => {
  for (const [index, value] of [
    [4, "2026-10-31"],
    [5, "2026-11-01"],
    [4, "2026-02-30"],
    [5, "2026-12-01"],
  ] as const) {
    const bad = [...rows[0]];
    bad[index] = value;
    expect(preview([bad]).canApply).toBe(false);
  }
});
it("handles timezone offsets as UTC cohort dates without guessing ambiguous local timestamps", () => {
  const record = [...rows[0]];
  record[1] = "2026-11-02T01:00:00+05:30";
  record[4] = "2026-11-02T03:00:00+05:30";
  record[5] = "2026-11-03T01:00:00+05:30";
  expect(
    preview([record], mapping, {
      ...context,
      period: { start: "2026-11-01", end: "2026-11-01" },
    }).canApply,
  ).toBe(true);
  record[1] = "11/01/2026";
  expect(preview([record]).canApply).toBe(false);
  expect(preview([record], { ...mapping, dateFormat: "mdy" }).canApply).toBe(
    true,
  );
});
it("requires the full selected window to mature, not just the records present in a partial export", () => {
  const result = previewCrm(
    readCrmFile(Papa.unparse({ fields: headers, data: rows })),
    mapping,
    context,
    new Date("2026-11-10T12:00Z"),
  );
  expect(result.canApply).toBe(false);
});
it("requires explicit classification for unknown stages and exact field selection", () => {
  const unknown = [...rows[0]];
  unknown[3] = "Surprise";
  expect(preview([unknown])).toMatchObject({
    canApply: false,
    unknownStages: ["Surprise"],
  });
  expect(() =>
    preview(rows, {
      ...mapping,
      columns: { ...mapping.columns, stage: "Missing" },
    }),
  ).toThrow("absent");
  expect(
    crmMappingSchema.safeParse({
      ...mapping,
      columns: { ...mapping.columns, campaign: mapping.columns.id },
    }).success,
  ).toBe(false);
});
it("does not pretend missing or unsupported revenue is zero or realized cash", () => {
  const unknown = [...rows[0]];
  unknown[6] = "";
  expect(preview([unknown]).totals.revenue).toBeNull();
  expect(
    preview(rows, {
      ...mapping,
      columns: { ...mapping.columns, revenue: null, currency: null },
      revenueAtWon: false,
    }).totals.revenue,
  ).toBeNull();
  expect(
    crmMappingSchema.safeParse({ ...mapping, revenueAtWon: false }).success,
  ).toBe(false);
});
it("rejects currency mixing and spreadsheet formulas on contributing won values", () => {
  for (const [index, value] of [
    [7, "INR"],
    [6, "=100+200"],
    [6, "1,000"],
    [6, "-20"],
    [6, "1.001"],
  ] as const) {
    const record = [...rows[0]];
    record[index] = value;
    expect(preview([record]).canApply).toBe(false);
  }
});
it("supports purchase cohorts without fabricating lead or qualification counts", () => {
  const record = [...rows[0]];
  record[4] = "";
  const result = preview([record], {
    ...mapping,
    unit: "purchase",
    columns: { ...mapping.columns, qualified: null },
  });
  expect(result.canApply).toBe(true);
  expect(result.totals).toEqual({
    leads: null,
    qualified: null,
    customers: 1,
    spend: null,
    revenue: 100.1,
  });
});
it("normalizes mapping order for comparison, while detecting changed attribution or stage rules", () => {
  expect(
    sameCrmMapping(mapping, {
      ...mapping,
      stages: {
        Lost: "other",
        Won: "won",
        Qualified: "qualified",
        New: "other",
      },
    }),
  ).toBe(true);
  expect(sameCrmMapping(mapping, { ...mapping, campaignId: "other" })).toBe(
    false,
  );
  expect(
    sameCrmMapping(mapping, {
      ...mapping,
      stages: { ...mapping.stages, New: "qualified" },
    }),
  ).toBe(false);
});
it("reads legacy outcomes and preserves structured mapping metadata only for imported outcomes", () => {
  const totals = preview().totals;
  expect(readOutcomeRecord(JSON.stringify(totals))).toEqual({
    outcome: totals,
  });
  expect(
    readOutcomeRecord(
      JSON.stringify({ schemaVersion: 2, values: totals, crmMapping: mapping }),
    ),
  ).toMatchObject({ outcome: totals, outcomeCrmMapping: mapping });
});
it("bounds rows, columns and errors and makes suggestions without guessing revenue or campaign names", () => {
  expect(() => readCrmFile("id,id\na,a")).toThrow("unique");
  expect(() => readCrmFile("x".repeat(2 * 1024 * 1024 + 1))).toThrow("2 MB");
  expect(
    suggestCrmColumns([
      "Record ID",
      "Create Date",
      "Email",
      "Campaign Name",
      "Amount",
      "Close Date",
    ]),
  ).toMatchObject({
    id: "Record ID",
    acquired: "Create Date",
    campaign: null,
    revenue: null,
    won: null,
  });
  const unknown = Array.from({ length: 30 }, (_, i) => [
    ...rows[0].map((v, j) => (j === 0 ? `r${i}` : j === 3 ? "Unknown" : v)),
  ]);
  expect(preview(unknown)).toMatchObject({ issueCount: 30, canApply: false });
  expect(preview(unknown).issues).toHaveLength(20);
});

it("rejects obvious contact-detail mappings and inconsistent record units without silently dropping them", () => {
  expect(
    crmMappingSchema.safeParse({
      ...mapping,
      columns: { ...mapping.columns, id: "Email" },
    }).success,
  ).toBe(false);
});
it("keeps a zero won-value cohort distinct from unknown and sums small amounts in cents", () => {
  const first = [...rows[0]],
    second = [...rows[0]];
  first[6] = "0.10";
  second[0] = "other";
  second[6] = "0.20";
  expect(preview([first, second]).totals.revenue).toBe(0.3);
  const zero = [...rows[0]];
  zero[6] = "0";
  expect(preview([zero]).totals.revenue).toBe(0);
});
it("accepts exact UTC date/time only when explicitly selected and does not treat a forecast close date as a suggestion", () => {
  const record = [...rows[0]];
  record[1] = "2026-11-01 10:30:00";
  record[4] = "2026-11-02 10:30:00";
  record[5] = "2026-11-03 10:30:00";
  expect(preview([record]).canApply).toBe(false);
  expect(preview([record], { ...mapping, dateFormat: "utc" }).canApply).toBe(
    true,
  );
  expect(suggestCrmColumns(["Close Date"]).won).toBeNull();
});
