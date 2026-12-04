import { it, expect } from "vitest";
import Papa from "papaparse";
import {
  parseCohortImport,
  cohortTemplate,
  COHORT_COLUMNS,
  type CohortImportContext,
} from "../cohort-import";
const context: CohortImportContext = {
  period: { start: "2026-11-01", end: "2026-11-02" },
  scope: "Campaign A",
  currency: "USD",
  maturityDays: 7,
};
const now = new Date("2026-11-15T00:00Z");
const rows = [
  [
    "2026-11-01",
    "2026-11-08",
    "7",
    "USD",
    "Campaign A",
    "50",
    "20",
    "5",
    "100.10",
    "200.20",
  ],
  [
    "2026-11-02",
    "2026-11-09",
    "7",
    "USD",
    "Campaign A",
    "50",
    "20",
    "5",
    "100.20",
    "300.30",
  ],
];
function csv(data = rows, headers: readonly string[] = COHORT_COLUMNS) {
  return Papa.unparse({ fields: [...headers], data });
}
it("combines complete daily cohorts and sums money in cents", () => {
  expect(parseCohortImport(csv(), context, now)).toMatchObject({
    rows: 2,
    totals: {
      leads: 100,
      qualified: 40,
      customers: 10,
      spend: 200.3,
      revenue: 500.5,
    },
    lastObservedThrough: "2026-11-09",
    unknownFields: [],
  });
});
it("requires explicit missing days instead of filling gaps with zeros", () => {
  expect(() => parseCohortImport(csv(rows.slice(0, 1)), context, now)).toThrow(
    "missing",
  );
});
it("rejects duplicate cohort days instead of double counting", () => {
  expect(() =>
    parseCohortImport(csv([rows[0], rows[0]]), context, now),
  ).toThrow("duplicate");
});
it("rejects mixed scopes, currencies and lag definitions", () => {
  for (const [index, value] of [
    [4, "Campaign B"],
    [3, "INR"],
    [2, "14"],
  ] as const) {
    const changed = rows.map((row) => [...row]);
    changed[1][index] = value;
    expect(() => parseCohortImport(csv(changed), context, now)).toThrow(
      "match",
    );
  }
});
it("requires the same fixed maturation window for each acquisition cohort", () => {
  const changed = rows.map((row) => [...row]);
  changed[1][1] = "2026-11-14";
  expect(() => parseCohortImport(csv(changed), context, now)).toThrow(
    "fixed observation window",
  );
});
it("rejects incomplete current-day observation windows", () => {
  expect(() =>
    parseCohortImport(csv(), context, new Date("2026-11-09T23:59Z")),
  ).toThrow("has not finished");
});
it("retains unknown totals if any daily value is blank, rather than presenting a partial sum", () => {
  const changed = rows.map((row) => [...row]);
  changed[1][9] = "";
  expect(parseCohortImport(csv(changed), context, now)).toMatchObject({
    totals: { revenue: null, spend: 200.3 },
    unknownFields: ["revenue"],
  });
});
it("keeps verified zero distinct from unknown", () => {
  const changed = rows.map((row) => [...row]);
  changed[1][9] = "0";
  expect(parseCohortImport(csv(changed), context, now).totals.revenue).toBe(
    200.2,
  );
});
it("rejects impossible cohorts, formulas, fractional people and formatted numbers", () => {
  for (const [index, value] of [
    [6, "51"],
    [7, "21"],
    [5, "1.5"],
    [8, "=100+2"],
    [8, "$100"],
    [8, "1,000"],
    [8, "1e2"],
    [9, "-1"],
    [9, "1.001"],
  ] as const) {
    const changed = rows.map((row) => [...row]);
    changed[1][index] = value;
    expect(() => parseCohortImport(csv(changed), context, now)).toThrow();
  }
});
it("rejects personal-data columns, duplicate headers and missing columns", () => {
  for (const headers of [
    [...COHORT_COLUMNS, "email"],
    [...COHORT_COLUMNS.slice(0, -1), "spend"],
    COHORT_COLUMNS.slice(0, -1),
  ])
    expect(() => parseCohortImport(csv(rows, headers), context, now)).toThrow(
      "template columns",
    );
});
it("rejects invalid dates and rows outside the selected period", () => {
  for (const date of ["2026-02-30", "2026-11-03"]) {
    const changed = rows.map((row) => [...row]);
    changed[1][0] = date;
    expect(() => parseCohortImport(csv(changed), context, now)).toThrow();
  }
});
it("templates preserve blanks, exact scope and fixed observation dates", () => {
  const template = cohortTemplate({ ...context, scope: 'A, "quoted" scope' });
  const parsed = Papa.parse<string[]>(template).data;
  expect(parsed[1][4]).toBe('A, "quoted" scope');
  expect(parsed[2][1]).toBe("2026-11-09");
  expect(parsed[1][5]).toBe("");
  expect(
    parseCohortImport(template, { ...context, scope: 'A, "quoted" scope' }, now)
      .totals.leads,
  ).toBeNull();
});
it("escapes formula-like scope labels in downloads and roundtrips them safely", () => {
  const ctx = { ...context, scope: "=campaign" };
  const template = cohortTemplate(ctx);
  expect(template).toContain("'=campaign");
  expect(parseCohortImport(template, ctx, now).rows).toBe(2);
});
it("handles BOM, header reordering and reversed rows without changing totals", () => {
  const reversed = [...COHORT_COLUMNS].reverse();
  const data = rows.map((row) => [...row].reverse()).reverse();
  expect(
    parseCohortImport("\uFEFF" + csv(data, reversed), context, now).totals
      .spend,
  ).toBe(200.3);
});
it("replaces deterministic totals on repeated import, with no additive state", () => {
  expect(parseCohortImport(csv(), context, now)).toEqual(
    parseCohortImport(csv(), context, now),
  );
});
it("bounds file size and invalid preparation settings", () => {
  expect(() =>
    parseCohortImport("x".repeat(256 * 1024 + 1), context, now),
  ).toThrow("256 KB");
  expect(() => cohortTemplate({ ...context, scope: "" })).toThrow("scope");
  expect(() => cohortTemplate({ ...context, maturityDays: NaN })).toThrow(
    "lag",
  );
});
