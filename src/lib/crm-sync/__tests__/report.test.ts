import { it, expect } from "vitest";
import {
  buildRevenueReport,
  applyCampaignSpend,
  validateConfigFields,
} from "../report";
import { reportPeriods, snapshotFresh } from "../model";
import { config, fields, record } from "./fixture";
const now = new Date("2026-12-05T12:00Z"),
  meta = {
    provider: "hubspot" as const,
    version: 1,
    currency: "USD",
    timezone: "UTC",
    accountId: "1",
  };
it("uses the reporting calendar for rolling and mature windows", () => {
  expect(reportPeriods(30, 7, "UTC", now)).toMatchObject({
    period: { start: "2026-11-05", end: "2026-12-04" },
    maturePeriod: { start: "2026-11-05", end: "2026-11-27" },
  });
  expect(
    reportPeriods(7, 7, "Asia/Kolkata", new Date("2026-12-04T20:00Z"))
      .maturePeriod,
  ).toBeNull();
});
it("separates mature outcomes, immature records and unattributed/other source IDs", () => {
  const rows = [
    record,
    record,
    {
      ...record,
      id: "other",
      values: { ...record.values, campaign_id: "999" },
    },
    { ...record, id: "none", values: { ...record.values, campaign_id: "" } },
    {
      ...record,
      id: "maturing",
      created: "2026-12-03T12:00Z",
      values: { ...record.values, won_at: "not-a-date" },
    },
  ];
  const report = buildRevenueReport(rows, config, fields, meta, now);
  expect(report).toMatchObject({
    sourceRows: 5,
    duplicates: 1,
    immature: 1,
    unattributed: 1,
  });
  expect(report.campaigns.find((r) => r.campaignId === "123")).toMatchObject({
    matureRecords: 1,
    immatureRecords: 1,
    qualified: 1,
    customers: 1,
    value: 100,
    spend: null,
  });
  expect(report.campaigns.find((r) => r.campaignId === null)?.match).toBe(
    "unattributed",
  );
});
it("matches spend only by ID and does not turn missing CRM attribution into zero outcomes", () => {
  const report = buildRevenueReport([record], config, fields, meta, now),
    matched = applyCampaignSpend(
      report,
      new Map([
        ["123", { name: "Meta verified", spend: 200 }],
        ["777", { name: "No CRM matches", spend: 50 }],
      ]),
    );
  expect(matched.campaigns[0]).toMatchObject({
    name: "Meta verified",
    match: "matched",
    spend: 200,
    costPerQualified: 200,
    costPerCustomer: 200,
    valuePerSpend: 0.5,
  });
  expect(matched.campaigns[1]).toMatchObject({
    match: "no-crm-records",
    qualified: null,
    customers: null,
    valuePerSpend: null,
  });
});
it("quarantines conflicting identities across campaigns instead of double counting", () => {
  expect(() =>
    buildRevenueReport(
      [record, { ...record, values: { ...record.values, campaign_id: "999" } }],
      config,
      fields,
      meta,
      now,
    ),
  ).toThrow("Conflicting");
});
it("fails an entire snapshot for bad mature milestones or mixed contributing currencies", () => {
  for (const values of [
    { ...record.values, qualified_at: "" },
    { ...record.values, currency: "INR" },
    { ...record.values, stage: "Unknown" },
  ])
    expect(() =>
      buildRevenueReport([{ ...record, values }], config, fields, meta, now),
    ).toThrow("incomplete or inconsistent");
});
it("does not validate unrelated old milestones as if they were current cohort outcomes", () => {
  expect(
    buildRevenueReport(
      [
        {
          ...record,
          created: "2020-01-01T12:00Z",
          values: { ...record.values, won_at: "bad" },
        },
      ],
      config,
      fields,
      meta,
      now,
    ),
  ).toMatchObject({ outsidePeriod: 1, campaigns: [] });
});
it("keeps date-only CRM fields in their declared calendar while converting offset timestamps", () => {
  const dateFields = fields.map((f) =>
      f.id === "qualified_at" ? { ...f, kind: "date" as const } : f,
    ),
    r = {
      ...record,
      created: "2026-11-10T01:00Z",
      values: {
        ...record.values,
        stage: "Qualified",
        qualified_at: String(Date.parse("2026-11-10T00:00Z")),
        won_at: "",
        won_value: "",
      },
    };
  const report = buildRevenueReport(
    [r],
    { ...config, maturityDays: 0 },
    dateFields,
    { ...meta, timezone: "America/New_York" },
    now,
  );
  expect(report.campaigns[0]).toMatchObject({
    leads: 1,
    qualified: 0,
    customers: 0,
  });
});
it("can report blank current stages using explicit milestone history without inventing a classification", () => {
  const result = buildRevenueReport(
    [{ ...record, values: { ...record.values, stage: "" } }],
    config,
    fields,
    meta,
    now,
  );
  expect(result.campaigns[0].customers).toBe(1);
});
it("requires complete stage definitions and source-bound currency/provider settings", () => {
  expect(() =>
    validateConfigFields(config, fields, "hubspot", "USD"),
  ).not.toThrow();
  expect(() => validateConfigFields(config, fields, "zoho", "USD")).toThrow();
  expect(() =>
    validateConfigFields(
      { ...config, mapping: { ...config.mapping, stages: { New: "other" } } },
      fields,
      "hubspot",
      "USD",
    ),
  ).toThrow("Classify every");
});
it("stale or failed snapshots cannot be reported as fresh", () => {
  const report = buildRevenueReport([record], config, fields, meta, now);
  expect(snapshotFresh(report, 1, null, now)).toBe(true);
  expect(snapshotFresh(report, 2, null, now)).toBe(false);
  expect(snapshotFresh(report, 1, "failed", now)).toBe(false);
  expect(snapshotFresh(report, 1, null, new Date(+now + 27 * 3600000))).toBe(
    false,
  );
});
