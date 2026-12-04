import Papa from "papaparse";
import {
  dateSchema,
  periodSchema,
  outcomesSchema,
  days,
  type Outcomes,
} from "./model";
export interface CohortImportContext {
  period: { start: string; end: string };
  scope: string;
  currency: string;
  maturityDays: number;
}
export interface CohortImportPreview {
  context: CohortImportContext;
  rows: number;
  totals: Outcomes;
  lastObservedThrough: string;
  unknownFields: string[];
}
export const COHORT_COLUMNS = [
  "cohort_date",
  "observed_through",
  "maturity_days",
  "currency",
  "scope",
  "leads",
  "qualified",
  "customers",
  "spend",
  "revenue",
] as const;
const fields = ["leads", "qualified", "customers", "spend", "revenue"] as const;
export const MAX_COHORT_FILE_BYTES = 256 * 1024;
const fail = (message: string): never => {
  throw new Error(message);
};
export function validateImportContext(
  context: CohortImportContext,
): CohortImportContext {
  const period = periodSchema.safeParse(context.period);
  if (!period.success)
    fail(
      "Choose a valid start and end date (at most 366 days) before importing.",
    );
  if (!context.scope.trim() || context.scope.length > 1000)
    fail("Enter the exact campaign, page or audience scope before importing.");
  if (!/^[A-Z]{3}$/.test(context.currency))
    fail("Choose the reporting currency before importing.");
  if (
    !Number.isInteger(context.maturityDays) ||
    context.maturityDays < 0 ||
    context.maturityDays > 365
  )
    fail("Choose an outcome lag from 0 to 365 days before importing.");
  return { ...context, period: period.data!, scope: context.scope.trim() };
}
export function shiftedDate(date: string, days: number) {
  return new Date(Date.parse(date + "T00:00Z") + days * 86400000)
    .toISOString()
    .slice(0, 10);
}
export function cohortTemplate(input: CohortImportContext) {
  const context = validateImportContext(input),
    rows = Array.from({ length: days(context.period) }, (_, i) => {
      const date = shiftedDate(context.period.start, i);
      return [
        date,
        shiftedDate(date, context.maturityDays),
        context.maturityDays,
        context.currency,
        context.scope,
        "",
        "",
        "",
        "",
        "",
      ];
    });
  return Papa.unparse(
    { fields: [...COHORT_COLUMNS], data: rows },
    { escapeFormulae: true, newline: "\r\n" },
  );
}
export function parseCohortImport(
  csv: string,
  input: CohortImportContext,
  now = new Date(),
): CohortImportPreview {
  const context = validateImportContext(input);
  if (new TextEncoder().encode(csv).length > MAX_COHORT_FILE_BYTES)
    fail("Use a cohort summary CSV no larger than 256 KB.");
  const parsed = Papa.parse<string[]>(csv.replace(/^\uFEFF/, ""), {
    skipEmptyLines: "greedy",
  });
  if (parsed.errors.length)
    fail(
      "The CSV could not be read. Check quoting and delimiters against the template.",
    );
  if (!parsed.data.length) fail("The CSV is empty.");
  const headers = parsed.data[0].map((s) => s.trim());
  if (
    headers.length !== COHORT_COLUMNS.length ||
    new Set(headers).size !== headers.length ||
    COHORT_COLUMNS.some((h) => !headers.includes(h))
  )
    fail(
      "Use exactly the template columns. Remove personal details and unrelated fields before importing.",
    );
  const rows = parsed.data.slice(1);
  if (!rows.length || rows.length > 366)
    fail("Include one row per cohort day, up to 366 days.");
  const seen = new Set<string>(),
    totals: Outcomes = {
      leads: 0,
      qualified: 0,
      customers: 0,
      spend: 0,
      revenue: 0,
    };
  const moneyCents = { spend: 0, revenue: 0 };
  let lastObservedThrough = "";
  for (let index = 0; index < rows.length; index++) {
    const raw = rows[index],
      line = index + 2;
    if (raw.length !== headers.length)
      fail(`Row ${line}: column count differs from the template.`);
    const row = Object.fromEntries(headers.map((h, i) => [h, raw[i].trim()]));
    const date = row.cohort_date,
      through = row.observed_through;
    if (
      !dateSchema.safeParse(date).success ||
      !dateSchema.safeParse(through).success
    )
      fail(`Row ${line}: use real YYYY-MM-DD dates.`);
    if (date < context.period.start || date > context.period.end)
      fail(
        `Row ${line}: cohort date is outside the selected period. Split baseline and test into separate imports.`,
      );
    if (seen.has(date))
      fail(
        `Row ${line}: duplicate cohort day. Aggregate distinct records once per day before importing.`,
      );
    seen.add(date);
    if (
      row.scope !== context.scope &&
      !(row.scope === "'" + context.scope && /^[=+\-@\t\r]/.test(context.scope))
    )
      fail(`Row ${line}: scope does not match this experiment.`);
    if (row.currency !== context.currency)
      fail(
        `Row ${line}: currency does not match. Convert the ledger consistently before importing.`,
      );
    if (
      !/^\d+$/.test(row.maturity_days) ||
      Number(row.maturity_days) !== context.maturityDays
    )
      fail(`Row ${line}: outcome lag does not match this experiment.`);
    if (through !== shiftedDate(date, context.maturityDays))
      fail(
        `Row ${line}: observed_through must equal cohort_date plus the declared lag. Use the same fixed observation window for every cohort.`,
      );
    if (through >= now.toISOString().slice(0, 10))
      fail(
        `Row ${line}: the observation window has not finished. Use completed UTC days only.`,
      );
    lastObservedThrough =
      through > lastObservedThrough ? through : lastObservedThrough;
    const values = {} as Outcomes;
    for (const field of fields) {
      const value = row[field];
      if (value === "") {
        values[field] = null;
        continue;
      }
      const valid =
        field === "spend" || field === "revenue"
          ? /^\d+(\.\d{1,2})?$/
          : /^\d+$/;
      if (!valid.test(value))
        fail(
          `Row ${line}: ${field} must be a plain nonnegative number; blank means unknown. Do not use formulas, separators or currency symbols.`,
        );
      values[field] = Number(value);
    }
    const checked = outcomesSchema.safeParse(values);
    if (!checked.success)
      fail(`Row ${line}: ${checked.error.issues[0].message}`);
    for (const field of fields) {
      if (values[field] === null || totals[field] === null) {
        totals[field] = null;
        continue;
      }
      if (field === "spend" || field === "revenue") {
        moneyCents[field] += Math.round(values[field]! * 100);
        if (
          !Number.isSafeInteger(moneyCents[field]) ||
          moneyCents[field] > 1e14
        )
          fail(`Combined ${field} exceeds the supported total.`);
        totals[field] = moneyCents[field] / 100;
      } else totals[field] = totals[field]! + values[field]!;
    }
  }
  if (seen.size !== days(context.period))
    fail(
      "Some cohort days are missing. Include every selected day and explicitly enter 0 only for verified zero outcomes.",
    );
  const checked = outcomesSchema.safeParse(totals);
  if (!checked.success)
    fail(`Combined totals are not valid: ${checked.error.issues[0].message}`);
  return {
    context,
    rows: rows.length,
    totals,
    lastObservedThrough,
    unknownFields: fields.filter((field) => totals[field] === null),
  };
}
