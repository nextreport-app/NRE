import { hasCompleteComparisonReach } from "./csv-metric-evidence";
import { aggregateReach } from "./reach-aggregation";
import { dailyPeriodReach } from "./daily-period-reach";
import { dailyObjectiveMetricKey } from "./daily-metric-selection";
/**
 * Cross-check generated report totals against independent sums from the uploaded CSV.
 *
 * Weekly spend compares campaign-slide totals to a fresh sum of raw daily rows in
 * the labeled report window (not splitMtdDaily's cached slice). Numeric mismatch
 * means values disagree. Dates with no observations are separate source-coverage
 * notices: Meta can omit no-delivery days, so absence alone proves no numeric error.
 */

import type { NreRow } from "./columns";
import type { MetricRow } from "./types";
import type { ComparisonReportData, Platform, ReportData, ReportType, TableRowData } from "./report-data";
import type { HistoricalReportData } from "./historical-report-data";
import type { DayBreakdownReportData } from "./day-breakdown-report-data";
import { adSetKey } from "./ad-sets";
import { filterRowsByCampaigns } from "./campaigns";
import { mergeComparisonPeriodRows } from "./comparison-coverage";
import { splitMtdDaily, aggregateRows } from "./aggregate";
import { filterNreRowsByDateRange } from "./date-range";
import { parseCellNum, fmtCurrency, fmtNumber, fmtPercent, fmtCurrency2dp } from "./format";
import { blendedCostPerLinkClickFromRows, combinedCtrCpcFromRows, sumLinkClicksFromRows } from "./ctr-cpc";
import { getDateRangeAbbrLabel } from "./dates";
import {
  buildCampaignObjectiveMap,
  groupResultsByCampaignObjective,
  normalizeCampaignName,
  type ResultLabels,
} from "./objective";
import type { ResultCountingMode } from "./meta-csv-export-counting";
import {
  capRangeToData,
  computeMtdRangeIso,
  computeWeeklyRangeOptions,
  resolveStandardChartRange,
  type DateRangeIso,
} from "./date-range";
import { eachDayInWeeklyRange, validateWeeklyCsvDayRowsPresent } from "./weekly-csv-coverage";
import { filterRawRowsToRange } from "./creative-report-data";
import { objectiveRate } from "./objective-rate";
import { resolveObjectiveFromResultType } from "./result-type-map";
import { parseCprFromDisplay } from "./cpr-parity";

export type CsvVerificationStatus = "ok" | "mismatch" | "skipped";

export interface CsvVerificationCheck {
  metric: string;
  scope: string;
  reportDisplay: string;
  csvDisplay: string;
  status: "ok" | "mismatch";
  note?: string;
}

export interface CsvCoverageWarning {
  scope: string;
  missingDays: string[];
  message: string;
}

export interface CsvVerificationResult {
  /** Reference to a privately recorded operational incident; not proof of a fix. */
  qualityIncidentId?: string;
  status: CsvVerificationStatus;
  checks: CsvVerificationCheck[];
  /** Source completeness is separate from agreement with the available rows. */
  coverageWarnings?: CsvCoverageWarning[];
  /** Comparison import advisories, even when all available totals match. */
  metricWarnings?: string[];
  primaryResultLabel?: string;
  canAlignWithCsvExport?: boolean;
  alignedWithCsvExport?: boolean;
  /** Windows whose available observations were compared; date coverage is separate. */
  scopesVerified?: string[];
  /** When status is skipped — shown in the wizard instead of hiding the row. */
  skipReason?: string;
}

export interface ReconcileStandardReportInput {
  report: ReportData;
  mtdDailyRows: NreRow[];
  selectedCampaigns?: string[] | null;
  weeklyRange?: DateRangeIso;
  reportType: ReportType;
  timezone: string;
  currencySymbol: string;
  now?: Date;
  resultCountingMode?: ResultCountingMode;
  /** Previous Month Data upload rows — required to verify the Period row when included. */
  periodRows?: NreRow[] | null;
  /** Wizard-confirmed objectives — same overrides as buildReportData. */
  campaignObjectives?: Record<string, ResultLabels> | null;
  platform?: Platform;
}

const NON_META_SKIP_REASON =
  "CSV cross-check is enabled for Meta first. Google and TikTok use the same engine but are not auto-verified yet.";

/** Minor spend drift from rounding / display — not flagged (user: ~$1–2 is OK). */
const SPEND_AMOUNT_TOLERANCE = 2;
/** Cost per result may differ slightly when spend is in the band above. */
const CPR_TOLERANCE = 1;
/** Blended CTR (all) — percentage points. */
const CTR_TOLERANCE = 0.2;
/** Blended CPC (all) — currency units (display rounding). */
const CPC_ALL_TOLERANCE = 0.06;

function closeEnough(a: number, b: number, tol: number): boolean {
  return Math.abs(a - b) <= tol;
}

/** Results must match the CSV exactly (whole numbers — no 25 vs 26). */
export function resultsMatch(reportResults: number, csvResults: number): boolean {
  return Math.abs(reportResults - csvResults) < 1e-9;
}

function sumSpend(rows: MetricRow[]): number {
  return rows.reduce((s, r) => s + parseCellNum(r.spend), 0);
}

function applyCampaignObjectiveOverrides(
  map: Map<string, ResultLabels>,
  campaignObjectives?: Record<string, ResultLabels> | null,
): Map<string, ResultLabels> {
  if (!campaignObjectives) return map;
  const out = new Map(map);
  for (const [name, objective] of Object.entries(campaignObjectives)) {
    out.set(normalizeCampaignName(name), objective);
  }
  return out;
}

function pinnedCampaignKeys(campaignObjectives?: Record<string, ResultLabels> | null): Set<string> {
  return new Set(Object.keys(campaignObjectives ?? {}).map((name) => normalizeCampaignName(name)));
}

/** Same campaign-level map as buildReportData Step 0 (MTD + primary period aggregated rows). */
function buildReportScopeObjectiveMap(
  split: NonNullable<ReturnType<typeof splitMtdDaily>>,
  reportType: ReportType,
  campaignObjectives?: Record<string, ResultLabels> | null,
): Map<string, ResultLabels> {
  const mtdRows = split.mtdRows ?? [];
  const weeklyRows = split.weeklyRows ?? [];
  const primaryRows =
    reportType === "WEEKLY" || reportType === "DAILY" ? weeklyRows : mtdRows;
  const map = buildCampaignObjectiveMap([...mtdRows, ...primaryRows]);
  return applyCampaignObjectiveOverrides(map, campaignObjectives);
}

/** Chart slide map: report map + last-30-window detection (see buildLast30DaysChartSlide). */
function buildChartWindowObjectiveMap(
  baseMap: Map<string, ResultLabels>,
  chartAggRows: MetricRow[],
  pinned: Set<string>,
): Map<string, ResultLabels> {
  const chartMap = new Map(baseMap);
  buildCampaignObjectiveMap(chartAggRows).forEach((labels, name) => {
    if (!pinned.has(name)) chartMap.set(name, labels);
    else if (!chartMap.has(name)) chartMap.set(name, labels);
  });
  return chartMap;
}

function resultsAndSpendForLabel(
  rows: MetricRow[],
  objectiveMap: Map<string, ResultLabels>,
  label: string,
  mode: ResultCountingMode,
): { results: number; attributedSpend: number } {
  const groups = groupResultsByCampaignObjective(rows, objectiveMap, undefined, mode);
  const group = groups.find((g) => g.label === label);
  return {
    results: group?.count ?? 0,
    attributedSpend: group?.totalSpend ?? sumSpend(rows),
  };
}

function sumResultsForLabel(
  rows: MetricRow[],
  objectiveMap: Map<string, ResultLabels>,
  label: string,
  mode: ResultCountingMode,
): number {
  return resultsAndSpendForLabel(rows, objectiveMap, label, mode).results;
}

/**
 * Independent CSV reference — sum daily export rows before ad-set rollup.
 * Rollup can inflate WEBSITE LEADS (Results || Website leads per day); Ads
 * Manager period totals match day-level Results rules instead.
 */
function sumResultsForLabelFromRawDailyRows(
  rawRows: NreRow[],
  objectiveMap: Map<string, ResultLabels>,
  label: string,
  mode: ResultCountingMode,
): number {
  if (rawRows.length === 0) return 0;
  return sumResultsForLabel(rawRows as MetricRow[], objectiveMap, label, mode);
}

function attributedSpendForLabelFromRawDailyRows(
  rawRows: NreRow[],
  objectiveMap: Map<string, ResultLabels>,
  label: string,
  mode: ResultCountingMode,
): number {
  if (rawRows.length === 0) return 0;
  return resultsAndSpendForLabel(rawRows as MetricRow[], objectiveMap, label, mode).attributedSpend;
}

function primaryResultColumn(report: ReportData): { label: string; costLabel: string; value: string; cprValue: string } | null {
  // An empty new month must not suppress verification of the week or rolling chart.
  const sources = [
    report.mtdRow.resultColumns,
    report.campaignSlides.map(slide => ({ label: slide.resultLabel, costLabel: slide.costLabel, value: slide.metrics.results, cprValue: slide.metrics.cpr })),
    (report.chart?.snapshot.objectives ?? []).map(objective => ({ label: objective.label, costLabel: objective.cprLabel, value: objective.resultsValue, cprValue: objective.cprValue })),
    report.periodRow.resultColumns,
  ];
  for (const source of sources) {
    const cols = source.filter(column => column.label !== "RESULTS");
    if (cols.length) return [...cols].sort((a, b) => parseCellNum(b.value) - parseCellNum(a.value))[0];
  }
  return null;
}

function primaryResultColumnFromTableRow(row: TableRowData): { label: string; costLabel: string; value: string; cprValue: string } | null {
  const cols = row.resultColumns.filter((c) => c.label !== "RESULTS");
  if (cols.length === 0) return null;
  const sorted = [...cols].sort((a, b) => parseCellNum(b.value) - parseCellNum(a.value));
  return sorted[0] ?? null;
}

function reportPeriodSpendFromSlides(report: ReportData): number {
  return report.campaignSlides.reduce((s, slide) => s + parseCellNum(slide.metrics.spend), 0);
}

function reportPeriodResultsFromSlides(report: ReportData, resultLabel: string): number {
  return report.campaignSlides
    .filter((slide) => slide.resultLabel === resultLabel)
    .reduce((s, slide) => s + parseCellNum(slide.metrics.results), 0);
}

/** CPR string shown on campaign slides — verification must match this, not a recomputed blend. */
function printedWeeklyCprDisplay(
  report: ReportData,
  resultLabel: string,
  blendedCpr: number,
  currencySymbol: string,
): string {
  const slides = report.campaignSlides.filter((slide) => slide.resultLabel === resultLabel);
  if (slides.length === 1) {
    return slides[0]!.metrics.cpr;
  }
  if (blendedCpr > 0) {
    return fmtCurrency(blendedCpr, currencySymbol);
  }
  return slides[0]?.metrics.cpr ?? "—";
}

function isNonAdditiveReachStyleResult(resultLabel: string): boolean {
  const result = resultLabel.toUpperCase();
  return result === "REACH" || result.includes("IMPRESSION") || result.includes("RECALL");
}

/** Primary result count — skip Reach: daily CSV sums are not period deduplicated (report uses campaign-level reach). */
function shouldVerifyPrimaryResults(resultLabel: string): boolean {
  return !isNonAdditiveReachStyleResult(resultLabel);
}

/** CPR in CSV verify only when report and CSV use the same cost-per-result math (skip derived rates like cost per 1K reach). */
function shouldVerifyCostPerResult(costLabel: string, resultLabel: string): boolean {
  const cost = costLabel.toUpperCase();
  if (cost.includes("1K REACH") || cost.includes("CPM") || cost.includes("FREQUENCY")) return false;
  if (isNonAdditiveReachStyleResult(resultLabel)) return false;
  return true;
}

function scopedChecks(params: {
  scope: string;
  currencySymbol: string;
  reportSpend: number;
  csvSpend: number;
  reportSpendDisplay: string;
  resultLabel: string;
  costLabel: string;
  reportResults: number;
  csvResults: number;
  reportResultsDisplay: string;
  reportCpr: number;
  csvCpr: number;
  reportCprDisplay: string;
  canAlignRef: { value: boolean };
  csvStandardResults: number;
  csvExportResults: number;
  countingMode: ResultCountingMode;
  /** When CPR uses objective-bucket spend (MTD columns, chart), pass spend basis for spend÷results. */
  cprReportSpend?: number;
  cprCsvSpend?: number;
  /** Combined Total: one Amount spent row per scope, then one check block per objective column. */
  skipSpendCheck?: boolean;
  /** Daily tables display per-day CPR, not a weighted period CPR. */
  skipCprCheck?: boolean;
  cprTolerance?: number;
}): CsvVerificationCheck[] {
  const {
    scope,
    currencySymbol,
    reportSpend,
    csvSpend,
    reportSpendDisplay,
    resultLabel,
    costLabel,
    reportResults,
    csvResults,
    reportResultsDisplay,
    reportCpr,
    csvCpr,
    reportCprDisplay,
    canAlignRef,
    csvStandardResults,
    csvExportResults,
    countingMode,
    cprReportSpend,
    cprCsvSpend,
    skipSpendCheck = false,
    skipCprCheck = false,
    cprTolerance = CPR_TOLERANCE,
  } = params;

  const checks: CsvVerificationCheck[] = [];
  const spendMatches = closeEnough(reportSpend, csvSpend, SPEND_AMOUNT_TOLERANCE);
  const resultsOk = resultsMatch(reportResults, csvResults);
  const cprMatches = closeEnough(reportCpr, csvCpr, cprTolerance);

  if (!skipSpendCheck) {
    checks.push({
      metric: "Amount spent",
      scope,
      reportDisplay: reportSpendDisplay,
      csvDisplay: fmtCurrency(csvSpend, currencySymbol),
      status: spendMatches ? "ok" : "mismatch",
      note: spendMatches
        ? undefined
        : `Report shows ${reportSpendDisplay}; CSV sums to ${fmtCurrency(csvSpend, currencySymbol)} for this window.`,
    });
  }

  if (shouldVerifyPrimaryResults(resultLabel)) {
    checks.push({
      metric: resultLabel,
      scope,
      reportDisplay: reportResultsDisplay,
      csvDisplay: fmtNumber(csvResults),
      status: resultsOk ? "ok" : "mismatch",
      note: resultsOk
        ? undefined
        : `Report shows ${Math.round(reportResults)}; CSV sums to ${Math.round(csvResults)} for this window.`,
    });
  }

  if (
    !skipCprCheck && shouldVerifyCostPerResult(costLabel, resultLabel) &&
    (reportResults > 0 || csvResults > 0)
  ) {
    const spendForReportCpr = cprReportSpend ?? reportSpend;
    const spendForCsvCpr = cprCsvSpend ?? csvSpend;
    const impliedReportCpr =
      reportResults > 0 && spendForReportCpr > 0 ? spendForReportCpr / reportResults : 0;
    const impliedCsvCpr = csvResults > 0 && spendForCsvCpr > 0 ? spendForCsvCpr / csvResults : 0;
    const cprTotalsMatch = closeEnough(impliedReportCpr, impliedCsvCpr, cprTolerance);
    const reportCprConsistent =
      impliedReportCpr <= 0 || closeEnough(reportCpr, impliedReportCpr, cprTolerance);
    const displayedCpr = parseCprFromDisplay(reportCprDisplay);
    const displayMatchesPrinted =
      impliedReportCpr <= 0 ||
      closeEnough(displayedCpr, impliedReportCpr, cprTolerance);
    const csvAttributedConsistent =
      impliedCsvCpr <= 0 || closeEnough(csvCpr, impliedCsvCpr, CPR_TOLERANCE) || closeEnough(csvCpr, impliedReportCpr, CPR_TOLERANCE);
    const cprOk =
      cprMatches &&
      cprTotalsMatch &&
      reportCprConsistent &&
      displayMatchesPrinted &&
      (csvAttributedConsistent || cprTotalsMatch);

    checks.push({
      metric: costLabel,
      scope,
      reportDisplay: reportCprDisplay,
      csvDisplay: csvCpr > 0 ? fmtCurrency2dp(csvCpr, currencySymbol) : "—",
      status: cprOk ? "ok" : "mismatch",
      note: !displayMatchesPrinted
          ? `Report ${costLabel} on the deck (${reportCprDisplay}) must match spend ÷ results (${fmtCurrency(impliedReportCpr, currencySymbol)}).`
          : !cprTotalsMatch
            ? `Cost per result should be spend ÷ results (${fmtCurrency(impliedReportCpr, currencySymbol)} vs CSV ${fmtCurrency(impliedCsvCpr, currencySymbol)}).`
            : !reportCprConsistent
              ? `Report ${costLabel} does not match spend ÷ results for this window.`
              : undefined,
    });
  }

  if (
    shouldVerifyPrimaryResults(resultLabel) &&
    countingMode === "standard" &&
    checks.some((c) => c.status === "mismatch" && c.metric === resultLabel) &&
    csvStandardResults !== csvExportResults
  ) {
    canAlignRef.value = true;
  }

  return checks;
}

function appendCtrCpcChecks(params: {
  checks: CsvVerificationCheck[];
  scope: string;
  rawRows: MetricRow[];
  reportCtrDisplay: string;
  reportCpcDisplay: string;
  currencySymbol: string;
  campaignSuffix?: string;
}): void {
  const {
    checks,
    scope,
    rawRows,
    reportCtrDisplay,
    reportCpcDisplay,
    currencySymbol,
    campaignSuffix,
  } = params;
  if (rawRows.length === 0) return;

  const { ctr: csvCtr, cpc: csvCpc } = combinedCtrCpcFromRows(rawRows);
  const reportCtr = parseCellNum(reportCtrDisplay);
  const reportCpc = parseCellNum(reportCpcDisplay);
  const suffix = campaignSuffix ? ` (${campaignSuffix})` : "";

  if (csvCtr > 0) {
    const matches = /\d/.test(reportCtrDisplay) && closeEnough(reportCtr, csvCtr, CTR_TOLERANCE);
    checks.push({
      metric: `CTR (all)${suffix}`,
      scope,
      reportDisplay: reportCtrDisplay,
      csvDisplay: fmtPercent(csvCtr),
      status: matches ? "ok" : "mismatch",
      note: matches
        ? undefined
        : "CTR (all) is blended from your CSV (total all-clicks ÷ impressions), not a simple average of daily rows.",
    });
  }

  if (csvCpc > 0) {
    const matches = /\d/.test(reportCpcDisplay) && closeEnough(reportCpc, csvCpc, CPC_ALL_TOLERANCE);
    checks.push({
      metric: `CPC (all)${suffix}`,
      scope,
      reportDisplay: reportCpcDisplay,
      csvDisplay: fmtCurrency2dp(csvCpc, currencySymbol),
      status: matches ? "ok" : "mismatch",
      note: matches
        ? undefined
        : "CPC (all) is total spend ÷ all-clicks for this window — not cost per link click.",
    });
  }
}

function parseDisplayNumber(display: string | undefined): number {
  if (!display || display === "—") return 0;
  return parseCellNum(display.replace(/[^0-9.\-]/g, ""));
}

/** Link clicks + cost per link click — must match blended CSV totals, not one day's cells. */
function appendLinkClickCpcChecks(params: {
  checks: CsvVerificationCheck[];
  scope: string;
  rawRows: MetricRow[];
  reportLinkClicksDisplay?: string;
  reportCplcDisplay?: string;
  currencySymbol: string;
  campaignSuffix?: string;
}): void {
  const {
    checks,
    scope,
    rawRows,
    reportLinkClicksDisplay,
    reportCplcDisplay,
    currencySymbol,
    campaignSuffix,
  } = params;
  if (rawRows.length === 0) return;
  const suffix = campaignSuffix ? ` (${campaignSuffix})` : "";

  const csvLinkClicks = sumLinkClicksFromRows(rawRows);
  const reportLinkClicks = parseDisplayNumber(reportLinkClicksDisplay);
  if (csvLinkClicks > 0 && reportLinkClicks > 0) {
    checks.push({
      metric: `Link clicks${suffix}`,
      scope,
      reportDisplay: reportLinkClicksDisplay ?? "—",
      csvDisplay: fmtNumber(csvLinkClicks),
      status: reportLinkClicks === csvLinkClicks ? "ok" : "mismatch",
      note:
        reportLinkClicks === csvLinkClicks
          ? undefined
          : "Link clicks must be the sum of the CSV Link clicks column for this window — not Clicks (all).",
    });
  }

  const csvCplc = blendedCostPerLinkClickFromRows(rawRows);
  const reportCplc = parseDisplayNumber(reportCplcDisplay);
  if (csvCplc > 0 && reportCplc > 0) {
    checks.push({
      metric: `Cost per link click${suffix}`,
      scope,
      reportDisplay: reportCplcDisplay ?? "—",
      csvDisplay: fmtCurrency2dp(csvCplc, currencySymbol),
      status: closeEnough(reportCplc, csvCplc, CPC_ALL_TOLERANCE) ? "ok" : "mismatch",
      note: closeEnough(reportCplc, csvCplc, CPC_ALL_TOLERANCE)
        ? undefined
        : "Cost per link click = total spend ÷ total link clicks for the window — not an average of daily CPC cells.",
    });
  }
}

function linkClickMetricsFromSlide(slide: {
  dynamicMetrics?: ({ key: string; value: string } | null)[];
  additionalMetricsSlide?: ({ key: string; value: string } | null)[];
}): {
  linkClicks?: string;
  cplc?: string;
} {
  const metrics = [...(slide.dynamicMetrics ?? []), ...(slide.additionalMetricsSlide ?? [])];
  const linkClicks = metrics.find((m) => m?.key === "link_clicks")?.value;
  const cplc = metrics.find((m) => m?.key === "cpc_link_click")?.value;
  return { linkClicks, cplc };
}

function adSetSlideScope(parentScope: string, adSetName: string): string {
  const short = adSetName.length > 36 ? `${adSetName.slice(0, 33)}…` : adSetName;
  return `${parentScope} · Ad set: ${short}`;
}

function filterWeeklyRawForAdSet(rawRows: NreRow[], campaignName: string, adSetName: string): NreRow[] {
  const want = adSetKey(campaignName.trim(), adSetName.trim());
  return rawRows.filter((r) => adSetKey(String(r.campaign_name ?? "").trim(), String(r.ad_set_name ?? "").trim()) === want);
}

function combinedTotalObjectiveColumns(row: TableRowData) {
  return row.resultColumns.filter((c) => c.label !== "RESULTS");
}

/** MTD / Previous month — verify spend once, then each objective column with bucket spend ÷ results. */
function appendCombinedTotalObjectiveVerification(params: {
  checks: CsvVerificationCheck[];
  scope: string;
  currencySymbol: string;
  tableRow: TableRowData;
  rawRows: NreRow[];
  objectiveMap: Map<string, ResultLabels>;
  countingMode: ResultCountingMode;
  canAlignRef: { value: boolean };
}): void {
  const { checks, scope, currencySymbol, tableRow, rawRows, objectiveMap, countingMode, canAlignRef } = params;
  if (rawRows.length === 0 || !tableRow.hasData) return;

  const csvTotalSpend = sumSpend(rawRows as MetricRow[]);
  const reportTotalSpend = parseCellNum(tableRow.spend);
  const spendMatches = closeEnough(reportTotalSpend, csvTotalSpend, SPEND_AMOUNT_TOLERANCE);

  checks.push({
    metric: "Amount spent",
    scope,
    reportDisplay: tableRow.spend,
    csvDisplay: fmtCurrency(csvTotalSpend, currencySymbol),
    status: spendMatches ? "ok" : "mismatch",
    note: spendMatches
      ? undefined
      : `Report shows ${tableRow.spend}; CSV sums to ${fmtCurrency(csvTotalSpend, currencySymbol)} for this window.`,
  });

  const displayedObjectives = new Set(combinedTotalObjectiveColumns(tableRow).map(c => c.label));
  const missingObjectives = new Set<string>();
  for (const row of rawRows) {
    const text = (row.result_type ?? "").trim();
    if (!text || /^(?:lead|leads|result|results|conversion|conversions)$/i.test(text) || parseCellNum(row.results) <= 0) continue;
    const source = resolveObjectiveFromResultType(text);
    if (source && !displayedObjectives.has(source.resultLabel)) missingObjectives.add(source.resultLabel);
  }
  for (const label of missingObjectives) checks.push({
    metric: "Source objective coverage", scope, reportDisplay: "Not represented", csvDisplay: label,
    status: "mismatch", note: `The CSV contains positive ${label} Results, but this objective is missing from the table. Review mixed goals or the objective override before sharing.`,
  });

  for (const col of combinedTotalObjectiveColumns(tableRow)) {
    const evidence = tableRow.accounting?.[col.label];
    const bucketSpend = attributedSpendForLabelFromRawDailyRows(rawRows, objectiveMap, col.label, countingMode);
    const csvStdResults = sumResultsForLabelFromRawDailyRows(rawRows, objectiveMap, col.label, "standard");
    const csvResults = sumResultsForLabelFromRawDailyRows(rawRows, objectiveMap, col.label, countingMode);
    const csvExportResults = sumResultsForLabelFromRawDailyRows(
      rawRows,
      objectiveMap,
      col.label,
      "meta-csv-export",
    );
    const reportResults = parseCellNum(col.value);
    const csvCpr = csvResults > 0 && bucketSpend > 0 ? bucketSpend / csvResults : 0;
    const reportCpr = parseCprFromDisplay(col.cprValue);
    const expectedPrintedRate = objectiveRate(evidence?.spendBasis ?? bucketSpend, evidence?.resultCount ?? reportResults, col.label);
    if (expectedPrintedRate !== null && (col.label === "REACH" || col.label === "IMPRESSIONS")) {
      checks.push({ metric: `${col.costLabel} formula`, scope, reportDisplay: col.cprValue,
        csvDisplay: fmtCurrency2dp(expectedPrintedRate, currencySymbol),
        status: Math.abs(reportCpr - expectedPrintedRate) <= 0.0051 ? "ok" : "mismatch",
        note: "Checks the displayed rate and its units. Unique period Reach requires a period-level source; daily Reach is not additive.",
      });
    }


    checks.push(
      ...scopedChecks({
        scope,
        currencySymbol,
        reportSpend: reportTotalSpend,
        csvSpend: csvTotalSpend,
        reportSpendDisplay: tableRow.spend,
        resultLabel: col.label,
        costLabel: col.costLabel,
        reportResults,
        csvResults,
        reportResultsDisplay: col.value,
        reportCpr,
        csvCpr,
        reportCprDisplay: col.cprValue,
        canAlignRef,
        csvStandardResults: csvStdResults,
        csvExportResults: csvExportResults,
        countingMode,
        skipSpendCheck: true,
        cprTolerance: evidence?.spendBasis !== undefined ? 0.0051 : CPR_TOLERANCE,
        cprReportSpend: evidence?.spendBasis ?? bucketSpend,
        cprCsvSpend: bucketSpend,
      }),
    );
  }
}

/** Per ad-set slide — same metrics as campaign slide checks for the report week. */
function appendAdSetSlideChecks(params: {
  checks: CsvVerificationCheck[];
  parentScope: string;
  currencySymbol: string;
  adSlide: ReportData["adSetSlides"][number];
  rawRows: NreRow[];
  objectiveMap: Map<string, ResultLabels>;
  countingMode: ResultCountingMode;
}): void {
  const {
    checks,
    parentScope,
    currencySymbol,
    adSlide,
    rawRows,
    objectiveMap,
    countingMode,
  } = params;
  if (rawRows.length === 0) return;

  const scope = adSetSlideScope(parentScope, adSlide.adSetName);
  const csvSpend = sumSpend(rawRows as MetricRow[]);
  const reportSpend = parseCellNum(adSlide.metrics.spend);
  const csvStdResults = sumResultsForLabelFromRawDailyRows(
    rawRows,
    objectiveMap,
    adSlide.resultLabel,
    "standard",
  );
  const csvResults = sumResultsForLabelFromRawDailyRows(
    rawRows,
    objectiveMap,
    adSlide.resultLabel,
    countingMode,
  );
  const csvExportResults = sumResultsForLabelFromRawDailyRows(
    rawRows,
    objectiveMap,
    adSlide.resultLabel,
    "meta-csv-export",
  );
  const reportResults = parseCellNum(adSlide.metrics.results);
  const csvCpr = csvResults > 0 && csvSpend > 0 ? csvSpend / csvResults : 0;
  const canAlignRef = { value: false };

  checks.push(
    ...scopedChecks({
      scope,
      currencySymbol,
      reportSpend,
      csvSpend,
      reportSpendDisplay: adSlide.metrics.spend,
      resultLabel: adSlide.resultLabel,
      costLabel: adSlide.costLabel,
      reportResults,
      csvResults,
      reportResultsDisplay: adSlide.metrics.results,
      reportCpr: parseCprFromDisplay(adSlide.metrics.cpr),
      csvCpr,
      reportCprDisplay: adSlide.metrics.cpr,
      canAlignRef,
      csvStandardResults: csvStdResults,
      csvExportResults: csvExportResults,
      countingMode,
      cprReportSpend: reportSpend,
      cprCsvSpend: csvSpend,
    }),
  );

  appendCtrCpcChecks({
    checks,
    scope,
    rawRows,
    reportCtrDisplay: adSlide.metrics.ctr,
    reportCpcDisplay: adSlide.metrics.cpc,
    currencySymbol,
  });

  const { linkClicks, cplc } = linkClickMetricsFromSlide(adSlide);
  appendLinkClickCpcChecks({
    checks,
    scope,
    rawRows,
    reportLinkClicksDisplay: linkClicks,
    reportCplcDisplay: cplc,
    currencySymbol,
  });
}

export function reconcileStandardReportWithCsv(input: ReconcileStandardReportInput): CsvVerificationResult {
  const {
    report,
    mtdDailyRows,
    selectedCampaigns,
    reportType,
    timezone,
    currencySymbol,
    campaignObjectives,
    platform,
  } = input;
  if (platform && platform !== "META") {
    return { status: "skipped", checks: [], skipReason: NON_META_SKIP_REASON };
  }
  if (report.creativeOnly || reportType === "CREATIVE") {
    return { status: "skipped", checks: [] };
  }

  const filtered = filterRowsByCampaigns(mtdDailyRows, selectedCampaigns ?? null);
  if (filtered.length === 0) {
    return { status: "skipped", checks: [] };
  }

  const now = report.calculationContext ? new Date(report.calculationContext.asOf) : input.now ?? new Date();
  const countingMode: ResultCountingMode = input.resultCountingMode ?? "standard";
  const resolvedWeeklyForSplit =
    report.calculationContext?.primaryRange ?? input.weeklyRange ??
    (reportType === "WEEKLY" ? computeWeeklyRangeOptions(filtered, now, timezone)?.last7 : undefined);
  const effectiveWeeklyForSplit =
    resolvedWeeklyForSplit && reportType === "WEEKLY"
      ? capRangeToData(resolvedWeeklyForSplit, mtdDailyRows, now, timezone)
      : resolvedWeeklyForSplit;
  const split = splitMtdDaily(filtered, now, {
    ...(effectiveWeeklyForSplit ? { weeklyRange: effectiveWeeklyForSplit } : {}),
    timezone,
  });
  if (!split) {
    return { status: "skipped", checks: [] };
  }

  const primaryCol = primaryResultColumn(report);
  if (!primaryCol) {
    return { status: "skipped", checks: [], skipReason: "The selected campaigns have no objective data in the report periods to compare. No zero-delivery result has been verified. Choose an earlier period or review the CSV coverage before sharing." };
  }

  const resultLabel = primaryCol.label;
  const costLabel = primaryCol.costLabel;
  const canAlignRef = { value: false };
  const checks: CsvVerificationCheck[] = [];
  const coverageWarnings: CsvCoverageWarning[] = [];
  const reportObjectiveMap = report.calculationContext
    ? new Map(Object.entries(report.calculationContext.campaignObjectives))
    : buildReportScopeObjectiveMap(split, reportType, campaignObjectives);
  const pinned = pinnedCampaignKeys(campaignObjectives);

  // ── Month-to-date (Combined Total MTD row) ─────────────────────────────
  const mtdRawRows = report.calculationContext
    ? filterNreRowsByDateRange(filtered, report.calculationContext.combinedRange)
    : split.mtdRawRows ?? [];
  if (mtdRawRows.length > 0 && report.mtdRow.hasData) {
    const mtdScope = report.mtdRow.monthLabel
      ? `Month-to-date (${report.mtdRow.monthLabel})`
      : "Month-to-date";
    appendCombinedTotalObjectiveVerification({
      checks,
      scope: mtdScope,
      currencySymbol,
      tableRow: report.mtdRow,
      rawRows: mtdRawRows,
      objectiveMap: reportObjectiveMap,
      countingMode,
      canAlignRef,
    });
    appendCtrCpcChecks({
      checks,
      scope: mtdScope,
      rawRows: mtdRawRows as MetricRow[],
      reportCtrDisplay: report.mtdRow.ctr,
      reportCpcDisplay: report.mtdRow.cpc,
      currencySymbol,
    });
  }

  // ── Previous month (Combined Total Period row, when included) ───────────
  // This upload has its own saved campaign selection, already applied by its loader.
  // Match the same population the builder used, including campaigns paused this month.
  const filteredPeriodRows = input.periodRows ?? [];
  if (report.periodRow.hasData && filteredPeriodRows.length > 0) {
    const pmObjectiveMap = report.calculationContext
      ? new Map(Object.entries(report.calculationContext.periodObjectives))
      : applyCampaignObjectiveOverrides(buildCampaignObjectiveMap(filteredPeriodRows as MetricRow[]), campaignObjectives);
    appendCombinedTotalObjectiveVerification({
      checks,
      scope: "Previous month",
      currencySymbol,
      tableRow: report.periodRow,
      rawRows: filteredPeriodRows,
      objectiveMap: pmObjectiveMap,
      countingMode,
      canAlignRef,
    });
  }

  // ── Weekly / report period (campaign summary slides) ───────────────────
  const displayWeeklyRange =
    reportType === "WEEKLY" ? effectiveWeeklyForSplit : input.weeklyRange;

  const weeklyCoverage = displayWeeklyRange && reportType === "WEEKLY"
    ? validateWeeklyCsvDayRowsPresent(filtered, displayWeeklyRange, selectedCampaigns)
    : undefined;

  const weeklyRawRows =
    displayWeeklyRange && (reportType === "WEEKLY" || reportType === "DAILY")
      ? filterNreRowsByDateRange(filtered, displayWeeklyRange)
      : (split.weeklyRawRows ?? []);

  if (weeklyCoverage && displayWeeklyRange && weeklyRawRows.length === 0) {
    coverageWarnings.push({
      scope: `Report week (${getDateRangeAbbrLabel(displayWeeklyRange.startIso, displayWeeklyRange.endIso)})`,
      missingDays: eachDayInWeeklyRange(displayWeeklyRange),
      message: "There are no CSV rows for the selected campaigns in the confirmed report week. Only the available chart or other period totals were cross-checked; missing days were not verified as zero. Choose an earlier week if you intended to report the campaign’s earlier activity.",
    });
  } else if (weeklyCoverage && !weeklyCoverage.ok && weeklyCoverage.missingDays.length > 0) {
    coverageWarnings.push({
      scope: `Report week (${getDateRangeAbbrLabel(displayWeeklyRange!.startIso, displayWeeklyRange!.endIso)})`,
      missingDays: weeklyCoverage.missingDays,
      message: "Some dates have no rows for the selected campaigns. Meta exports can omit dates without delivery; this cross-check does not verify those missing days as zero. Confirm that the export covers your intended reporting window.",
    });
  }

  if (weeklyRawRows.length > 0 && report.campaignSlides.length > 0 && (reportType === "WEEKLY" || reportType === "DAILY")) {
    const csvWeeklySpend = sumSpend(weeklyRawRows as MetricRow[]);
    const csvStdWeeklyResults = sumResultsForLabelFromRawDailyRows(
      weeklyRawRows,
      reportObjectiveMap,
      resultLabel,
      "standard",
    );
    const csvWeeklyResults = sumResultsForLabelFromRawDailyRows(
      weeklyRawRows,
      reportObjectiveMap,
      resultLabel,
      countingMode,
    );
    const csvExportWeeklyResults = sumResultsForLabelFromRawDailyRows(
      weeklyRawRows,
      reportObjectiveMap,
      resultLabel,
      "meta-csv-export",
    );
    const reportWeeklySpend = reportPeriodSpendFromSlides(report);
    const reportWeeklyResults = reportPeriodResultsFromSlides(report, resultLabel);
    const reportWeeklyBucketSpend = report.campaignSlides.filter(s => s.resultLabel === resultLabel).reduce((sum, s) => sum + parseCellNum(s.metrics.spend), 0);
    const reportWeeklyCpr = reportWeeklyResults > 0 ? reportWeeklyBucketSpend / reportWeeklyResults : 0;
    const slideCpr = printedWeeklyCprDisplay(report, resultLabel, reportWeeklyCpr, currencySymbol);
    // Campaign slides show CPR as total period spend ÷ results (see
    // reportWeeklyCpr below). Attributed spend excludes zero-result days that
    // still count toward Ad Spend — using it here falsely showed ~$10 vs ~$17.
    const weeklyBucketSpend = attributedSpendForLabelFromRawDailyRows(weeklyRawRows, reportObjectiveMap, resultLabel, countingMode);
    const csvWeeklyCpr = csvWeeklyResults > 0 ? weeklyBucketSpend / csvWeeklyResults : 0;
    const weeklyScope =
      reportType === "DAILY"
        ? displayWeeklyRange
          ? `Selected day(s) (${getDateRangeAbbrLabel(displayWeeklyRange.startIso, displayWeeklyRange.endIso)})`
          : "Selected day(s)"
        : displayWeeklyRange
          ? `Report week (${getDateRangeAbbrLabel(displayWeeklyRange.startIso, displayWeeklyRange.endIso)})`
          : "Report week";

    checks.push(
      ...scopedChecks({
        scope: weeklyScope,
        currencySymbol,
        reportSpend: reportWeeklySpend,
        csvSpend: csvWeeklySpend,
        reportSpendDisplay: fmtCurrency(reportWeeklySpend, currencySymbol),
        resultLabel,
        costLabel,
        reportResults: reportWeeklyResults,
        csvResults: csvWeeklyResults,
        reportResultsDisplay: fmtNumber(reportWeeklyResults),
        reportCpr: reportWeeklyCpr,
        csvCpr: csvWeeklyCpr,
        reportCprDisplay: slideCpr,
        canAlignRef,
        csvStandardResults: csvStdWeeklyResults,
        csvExportResults: csvExportWeeklyResults,
        countingMode,
        cprReportSpend: reportWeeklyBucketSpend,
        cprCsvSpend: weeklyBucketSpend,
      }),
    );

    for (const slide of report.campaignSlides) {
      const campRaw = (weeklyRawRows as MetricRow[]).filter(
        (r) => normalizeCampaignName(r.campaign_name ?? "") === normalizeCampaignName(slide.campaignName),
      );
      const campaignSuffix =
        report.campaignSlides.length > 1
          ? slide.campaignName.length > 36
            ? `${slide.campaignName.slice(0, 33)}…`
            : slide.campaignName
          : undefined;
      appendCtrCpcChecks({
        checks,
        scope: weeklyScope,
        rawRows: campRaw,
        reportCtrDisplay: slide.metrics.ctr,
        reportCpcDisplay: slide.metrics.cpc,
        currencySymbol,
        campaignSuffix,
      });
      const { linkClicks, cplc } = linkClickMetricsFromSlide(slide);
      appendLinkClickCpcChecks({
        checks,
        scope: weeklyScope,
        rawRows: campRaw,
        reportLinkClicksDisplay: linkClicks,
        reportCplcDisplay: cplc,
        currencySymbol,
        campaignSuffix,
      });
    }

    for (const adSlide of report.adSetSlides) {
      const adRaw = filterWeeklyRawForAdSet(weeklyRawRows, adSlide.campaignName, adSlide.adSetName);
      appendAdSetSlideChecks({
        checks,
        parentScope: weeklyScope,
        currencySymbol,
        adSlide,
        rawRows: adRaw,
        objectiveMap: reportObjectiveMap,
        countingMode,
      });
    }
  }

  // ── Last 30 days (visual chart slide) ───────────────────────────────────
  if (report.chart && report.chart.totalAllSpend > 0) {
    const mtdCalendarRange = computeMtdRangeIso(filtered, now, timezone);
    const chartRange = resolveStandardChartRange({
      reportType,
      rows: mtdDailyRows,
      now,
      timezone,
      primaryRange: input.weeklyRange ?? null,
      calendarRange: mtdCalendarRange,
    });
    const capped = capRangeToData(chartRange, mtdDailyRows, now, timezone);
    const chartRaw = filterRawRowsToRange(filtered, capped.startIso, capped.endIso);
    const chartObjectiveMap = buildChartWindowObjectiveMap(reportObjectiveMap, chartRaw, pinned);

    const csvChartSpend = sumSpend(chartRaw as MetricRow[]);
    const csvStdChartResults = sumResultsForLabelFromRawDailyRows(
      chartRaw,
      chartObjectiveMap,
      resultLabel,
      "standard",
    );
    const csvChartResults = sumResultsForLabelFromRawDailyRows(
      chartRaw,
      chartObjectiveMap,
      resultLabel,
      countingMode,
    );
    const csvExportChartResults = sumResultsForLabelFromRawDailyRows(
      chartRaw,
      chartObjectiveMap,
      resultLabel,
      "meta-csv-export",
    );
    const chartObjectiveEntry = report.chart.snapshot.objectives.find((o) => o.label === resultLabel);
    const reportChartResults = chartObjectiveEntry ? parseCellNum(chartObjectiveEntry.resultsValue) : 0;
    const reportChartSpend = report.chart.totalAllSpend;
    const chartBucketSpend = attributedSpendForLabelFromRawDailyRows(chartRaw, chartObjectiveMap, resultLabel, countingMode);
    const reportChartCpr = chartObjectiveEntry ? parseCellNum(chartObjectiveEntry.cprValue) : 0;
    const csvChartCpr = csvChartResults > 0 ? chartBucketSpend / csvChartResults : 0;

    const chartScope = report.chart.periodSubLabel
      ? `Last 30 days (${report.chart.periodSubLabel})`
      : "Last 30 days (chart)";
    checks.push(
      ...scopedChecks({
        scope: chartScope,
        currencySymbol,
        reportSpend: reportChartSpend,
        csvSpend: csvChartSpend,
        reportSpendDisplay: fmtCurrency(reportChartSpend, currencySymbol),
        resultLabel,
        costLabel,
        reportResults: reportChartResults,
        csvResults: csvChartResults,
        reportResultsDisplay: chartObjectiveEntry?.resultsValue ?? fmtNumber(reportChartResults),
        reportCpr: reportChartCpr,
        csvCpr: csvChartCpr,
        reportCprDisplay:
          chartObjectiveEntry?.cprValue ??
          (reportChartResults > 0 && reportChartSpend > 0
            ? fmtCurrency(reportChartCpr, currencySymbol)
            : "—"),
        canAlignRef,
        csvStandardResults: csvStdChartResults,
        csvExportResults: csvExportChartResults,
        countingMode,
        cprReportSpend: attributedSpendForLabelFromRawDailyRows(chartRaw, chartObjectiveMap, resultLabel, countingMode),
        cprCsvSpend: attributedSpendForLabelFromRawDailyRows(chartRaw, chartObjectiveMap, resultLabel, countingMode),
      }),
    );
  }

  if (checks.length === 0) {
    return { status: "skipped", checks: [] };
  }

  return finalizeVerificationResult({
    checks,
    coverageWarnings,
    primaryResultLabel: resultLabel,
    canAlignRef,
    countingMode,
  });
}

function finalizeVerificationResult(params: {
  checks: CsvVerificationCheck[];
  coverageWarnings?: CsvCoverageWarning[];
  primaryResultLabel?: string;
  canAlignRef: { value: boolean };
  countingMode: ResultCountingMode;
}): CsvVerificationResult {
  const hasMismatch = params.checks.some((c) => c.status === "mismatch");
  const scopesVerified = [...new Set(params.checks.map((c) => c.scope))];
  return {
    status: hasMismatch ? "mismatch" : "ok",
    checks: params.checks,
    ...(params.coverageWarnings?.length ? { coverageWarnings: params.coverageWarnings } : {}),
    primaryResultLabel: params.primaryResultLabel,
    scopesVerified,
    canAlignWithCsvExport: hasMismatch && params.canAlignRef.value,
    alignedWithCsvExport: params.countingMode === "meta-csv-export",
  };
}

function sumComparisonPeriodFromRawRows(
  rows: NreRow[],
  objectiveMap: Map<string, ResultLabels>,
  mode: ResultCountingMode,
): { spend: number; results: number; cpr: number } {
  if (rows.length === 0) return { spend: 0, results: 0, cpr: 0 };
  const spend = sumSpend(rows as MetricRow[]);
  const byCampaign = new Map<string, NreRow[]>();
  for (const row of rows) {
    const name = (row.campaign_name || "Unknown Campaign").trim() || "Unknown Campaign";
    const list = byCampaign.get(name) ?? [];
    list.push(row);
    byCampaign.set(name, list);
  }
  let results = 0;
  for (const [name, campaignRows] of byCampaign) {
    const obj = objectiveMap.get(normalizeCampaignName(name)) ?? {
      resultLabel: "RESULTS",
      costLabel: "COST PER RESULT",
    };
    results += sumResultsForLabelFromRawDailyRows(campaignRows, objectiveMap, obj.resultLabel, mode);
  }
  const cpr = results > 0 ? spend / results : 0;
  return { spend, results, cpr };
}

export interface ReconcileComparisonReportInput {
  report: ComparisonReportData;
  mtdDailyRows: NreRow[];
  periodBSupplementalRows?: NreRow[] | null;
  selectedCampaigns: string[] | null | undefined;
  periodA: DateRangeIso;
  periodB: DateRangeIso;
  currencySymbol: string;
  resultCountingMode?: ResultCountingMode;
  campaignObjectives?: Record<string, ResultLabels> | null;
  platform?: Platform;
}

/** Comparison report — Period A and Period B totals vs CSV (same windows as buildComparisonReportData). */
export function reconcileComparisonReportWithCsv(input: ReconcileComparisonReportInput): CsvVerificationResult {
  if (input.platform && input.platform !== "META") {
    return { status: "skipped", checks: [], skipReason: NON_META_SKIP_REASON };
  }

  const filtered = filterRowsByCampaigns(input.mtdDailyRows, input.selectedCampaigns ?? null);
  const supplemental = input.periodBSupplementalRows?.length
    ? filterRowsByCampaigns(input.periodBSupplementalRows, input.selectedCampaigns ?? null)
    : undefined;

  const rowsA = filterNreRowsByDateRange(filtered, input.periodA);
  const rowsB = mergeComparisonPeriodRows(filtered, supplemental, input.periodB);
  if (rowsA.length === 0 && rowsB.length === 0) {
    return { status: "skipped", checks: [] };
  }

  const countingMode: ResultCountingMode = input.resultCountingMode ?? "standard";
  const canAlignRef = { value: false };
  const checks: CsvVerificationCheck[] = [];
  const objectiveMap = applyCampaignObjectiveOverrides(
    buildCampaignObjectiveMap(aggregateRows([...rowsA, ...rowsB])),
    input.campaignObjectives,
  );

  const single = input.report.campaigns.length === 1 ? input.report.campaigns[0] : null;
  if (single) {
    const reachGoal = /^(UNIQUE )?REACH$/i.test(single.objective);
    const impressionGoal = single.objective === "IMPRESSIONS";
    for (const [key, scope, rows] of [
      ["metricsA", input.report.periodALabel, rowsA],
      ["metricsB", input.report.periodBLabel, rowsB],
    ] as const) {
      const selected = rows.filter(row => (row.campaign_name || "Unknown Campaign").trim() === single.campaignName);
      const reach = hasCompleteComparisonReach(selected) ? aggregateReach(aggregateRows(selected)) : null;
      const spend = sumSpend(rows);
      const totals = input.report.totals[key];
      const check = (metric: "reach" | "results" | "cpr", expected: number | null, display: string) => {
        const matches = [single[key][metric], totals[metric]].every(value =>
          value.formatted === display && (expected === null ? value.value === null :
            value.value !== null && closeEnough(value.value, expected, 0.0051)),
        );
        checks.push({ metric, scope, reportDisplay: totals[metric].formatted, csvDisplay: display, status: matches ? "ok" : "mismatch" });
      };
      const label = reach === null ? "N/A" : fmtNumber(reach);
      check("reach", reach, label);
      if (!reachGoal && !impressionGoal) continue;
      // Both objectives use a cost per thousand. Only impressions are additive.
      const objective = reachGoal ? "REACH" : "IMPRESSIONS";
      const results = reachGoal ? reach : sumResultsForLabelFromRawDailyRows(selected, objectiveMap, objective, countingMode);
      const cost = results === null ? null : objectiveRate(spend, results, objective) ?? 0;
      checks.push({
        metric: "Amount spent", scope, reportDisplay: totals.spend.formatted, csvDisplay: fmtCurrency(spend, input.currencySymbol),
        status: closeEnough(totals.spend.value, spend, SPEND_AMOUNT_TOLERANCE) ? "ok" : "mismatch",
      });
      check("results", results, results === null ? "N/A" : fmtNumber(results));
      check("cpr", cost, cost === null ? "N/A" : cost > 0 ? fmtCurrency2dp(cost, input.currencySymbol) : "—");
    }
    if (reachGoal || impressionGoal) {
      return finalizeVerificationResult({ checks, primaryResultLabel: reachGoal ? "Reach" : "Impressions", canAlignRef, countingMode });
    }
  }

  // The CSV has no deduplicated cross-campaign audience. Verify spend
  // and explicitly reject invented combined reach, result or cost totals.
  if (input.report.campaigns.length > 1 && input.report.campaigns.some(c => /^(UNIQUE )?REACH$/i.test(c.objective))) {
    for (const [scope, rows, totals] of [
      [input.report.periodALabel, rowsA, input.report.totals.metricsA],
      [input.report.periodBLabel, rowsB, input.report.totals.metricsB],
    ] as const) {
      const spend = sumSpend(rows);
      checks.push({
        metric: "Amount spent", scope, reportDisplay: totals.spend.formatted, csvDisplay: fmtCurrency(spend, input.currencySymbol),
        status: closeEnough(totals.spend.value, spend, SPEND_AMOUNT_TOLERANCE) ? "ok" : "mismatch",
      });
      for (const key of ["reach", "results", "cpr"] as const) {
        checks.push({
          metric: key, scope, reportDisplay: totals[key].formatted, csvDisplay: "N/A",
          status: totals[key].value === null && totals[key].formatted === "N/A" ? "ok" : "mismatch",
          note: "Campaign audiences may overlap. No combined unique audience or cost is available.",
        });
      }
    }
    return finalizeVerificationResult({ checks, primaryResultLabel: "Reach", canAlignRef, countingMode });
  }

  const csvA = sumComparisonPeriodFromRawRows(rowsA, objectiveMap, countingMode);
  const csvB = sumComparisonPeriodFromRawRows(rowsB, objectiveMap, countingMode);
  const csvStdA = sumComparisonPeriodFromRawRows(rowsA, objectiveMap, "standard");
  const csvStdB = sumComparisonPeriodFromRawRows(rowsB, objectiveMap, "standard");
  const csvExportA = sumComparisonPeriodFromRawRows(rowsA, objectiveMap, "meta-csv-export");
  const csvExportB = sumComparisonPeriodFromRawRows(rowsB, objectiveMap, "meta-csv-export");

  const resultMetric = "Results (all campaigns)";
  const costLabel = "COST PER RESULT";

  const periodScopes: { scope: string; report: ComparisonReportData["totals"]["metricsA"]; csv: typeof csvA; csvStd: number; csvExport: number }[] = [
    {
      scope: input.report.periodALabel,
      report: input.report.totals.metricsA,
      csv: csvA,
      csvStd: csvStdA.results,
      csvExport: csvExportA.results,
    },
    {
      scope: input.report.periodBLabel,
      report: input.report.totals.metricsB,
      csv: csvB,
      csvStd: csvStdB.results,
      csvExport: csvExportB.results,
    },
  ];

  for (const period of periodScopes) {
    if (period.report.results.value === null || period.report.cpr.value === null) {
      checks.push({ metric: resultMetric, scope: period.scope, status: "mismatch", reportDisplay: "N/A", csvDisplay: String(period.csv.results) });
      continue;
    }
    checks.push(
      ...scopedChecks({
        scope: period.scope,
        currencySymbol: input.currencySymbol,
        reportSpend: period.report.spend.value,
        csvSpend: period.csv.spend,
        reportSpendDisplay: period.report.spend.formatted,
        resultLabel: resultMetric,
        costLabel,
        reportResults: period.report.results.value,
        csvResults: period.csv.results,
        reportResultsDisplay: period.report.results.formatted,
        reportCpr: period.report.cpr.value,
        csvCpr: period.csv.cpr,
        reportCprDisplay: period.report.cpr.formatted,
        canAlignRef,
        csvStandardResults: period.csvStd,
        csvExportResults: period.csvExport,
        countingMode,
      }),
    );
  }

  if (checks.length === 0) {
    return { status: "skipped", checks: [] };
  }

  return finalizeVerificationResult({ checks, primaryResultLabel: resultMetric, canAlignRef, countingMode });
}

export interface ReconcileHistoricalReportInput {
  report: HistoricalReportData;
  mtdDailyRows: NreRow[];
  selectedCampaigns: string[] | null | undefined;
  currencySymbol: string;
  resultCountingMode?: ResultCountingMode;
  campaignObjectives?: Record<string, ResultLabels> | null;
  platform?: Platform;
}

/** Multi-month report — each month total row vs CSV for that calendar month. */
export function reconcileHistoricalReportWithCsv(input: ReconcileHistoricalReportInput): CsvVerificationResult {
  if (input.platform && input.platform !== "META") {
    return { status: "skipped", checks: [], skipReason: NON_META_SKIP_REASON };
  }

  const filtered = filterRowsByCampaigns(input.mtdDailyRows, input.selectedCampaigns ?? null);
  if (filtered.length === 0 || input.report.comparisonRows.length === 0) {
    return { status: "skipped", checks: [] };
  }

  const countingMode: ResultCountingMode = input.resultCountingMode ?? "standard";
  const canAlignRef = { value: false };
  const checks: CsvVerificationCheck[] = [];
  let primaryLabel: string | undefined;

  for (const tableRow of input.report.comparisonRows) {
    if (!tableRow.hasData) continue;
    const monthRange = input.report.monthRanges.find((m) => m.fullMonthLabel === tableRow.monthLabel);
    if (!monthRange) continue;

    const monthRows = filterNreRowsByDateRange(filtered, monthRange);
    if (monthRows.length === 0) continue;

    const objectiveMap = applyCampaignObjectiveOverrides(buildCampaignObjectiveMap(monthRows), input.campaignObjectives);
    const col = primaryResultColumnFromTableRow(tableRow);
    if (!col) continue;
    primaryLabel = col.label;

    const csvSpend = sumSpend(monthRows as MetricRow[]);
    const csvStdResults = sumResultsForLabelFromRawDailyRows(monthRows, objectiveMap, col.label, "standard");
    const csvResults = sumResultsForLabelFromRawDailyRows(monthRows, objectiveMap, col.label, countingMode);
    const csvExportResults = sumResultsForLabelFromRawDailyRows(
      monthRows,
      objectiveMap,
      col.label,
      "meta-csv-export",
    );
    const attributedSpend = attributedSpendForLabelFromRawDailyRows(
      monthRows,
      objectiveMap,
      col.label,
      countingMode,
    );
    const csvCpr = csvResults > 0 && attributedSpend > 0 ? attributedSpend / csvResults : 0;

    checks.push(
      ...scopedChecks({
        scope: tableRow.monthLabel,
        currencySymbol: input.currencySymbol,
        reportSpend: parseCellNum(tableRow.spend),
        csvSpend,
        reportSpendDisplay: tableRow.spend,
        resultLabel: col.label,
        costLabel: col.costLabel,
        reportResults: parseCellNum(col.value),
        csvResults,
        reportResultsDisplay: col.value,
        reportCpr: parseCellNum(col.cprValue),
        csvCpr,
        reportCprDisplay: col.cprValue,
        canAlignRef,
        csvStandardResults: csvStdResults,
        csvExportResults: csvExportResults,
        countingMode,
      }),
    );
  }

  if (checks.length === 0) {
    return { status: "skipped", checks: [] };
  }

  return finalizeVerificationResult({ checks, primaryResultLabel: primaryLabel, canAlignRef, countingMode });
}

export interface ReconcileDayBreakdownReportInput {
  report: DayBreakdownReportData;
  mtdDailyRows: NreRow[];
  selectedCampaigns: string[] | null | undefined;
  currencySymbol: string;
  resultCountingMode?: ResultCountingMode;
  campaignObjectives?: Record<string, ResultLabels> | null;
  platform?: Platform;
}

/** Day-by-day table — range totals vs CSV for the selected window. */
export function reconcileDayBreakdownReportWithCsv(input: ReconcileDayBreakdownReportInput): CsvVerificationResult {
  if (input.platform && input.platform !== "META") {
    return { status: "skipped", checks: [], skipReason: NON_META_SKIP_REASON };
  }

  const filtered = filterRowsByCampaigns(input.mtdDailyRows, input.selectedCampaigns ?? null);
  const rowsInRange = filterNreRowsByDateRange(filtered, input.report.dateRange);
  if (rowsInRange.length === 0 || input.report.dayRows.every((r) => !r.hasData)) {
    return { status: "skipped", checks: [] };
  }

  const countingMode: ResultCountingMode = input.resultCountingMode ?? "standard";
  const canAlignRef = { value: false };
  const objectiveMap = applyCampaignObjectiveOverrides(buildCampaignObjectiveMap(rowsInRange), input.campaignObjectives);

  const sampleRow = input.report.dayRows.find((r) => r.hasData);
  const col = sampleRow ? primaryResultColumnFromTableRow(sampleRow) : null;
  if (!col) {
    return { status: "skipped", checks: [] };
  }

  let reportSpend = 0;
  let reportResults = 0;
  for (const day of input.report.dayRows) {
    if (!day.hasData) continue;
    reportSpend += parseCellNum(day.spend);
    const dayCol = day.resultColumns.find((c) => c.label === col.label);
    if (!dayCol) continue;
    const r = parseCellNum(dayCol.value);
    reportResults += r;
  }
  const reportCpr = reportResults > 0 ? reportSpend / reportResults : 0;

  const csvSpend = sumSpend(rowsInRange as MetricRow[]);
  const csvStdResults = sumResultsForLabelFromRawDailyRows(rowsInRange, objectiveMap, col.label, "standard");
  const csvResults = sumResultsForLabelFromRawDailyRows(rowsInRange, objectiveMap, col.label, countingMode);
  const csvExportResults = sumResultsForLabelFromRawDailyRows(
    rowsInRange,
    objectiveMap,
    col.label,
    "meta-csv-export",
  );
  const attributedSpend = attributedSpendForLabelFromRawDailyRows(
    rowsInRange,
    objectiveMap,
    col.label,
    countingMode,
  );
  const csvCpr = csvResults > 0 && attributedSpend > 0 ? attributedSpend / csvResults : 0;

  const checks = scopedChecks({
    scope: "Selected date range",
    skipCprCheck: true,
    currencySymbol: input.currencySymbol,
    reportSpend,
    csvSpend,
    reportSpendDisplay: fmtCurrency(reportSpend, input.currencySymbol),
    resultLabel: col.label,
    costLabel: col.costLabel,
    reportResults,
    csvResults,
    reportResultsDisplay: fmtNumber(reportResults),
    reportCpr,
    csvCpr,
    reportCprDisplay: reportCpr > 0 ? fmtCurrency(reportCpr, input.currencySymbol) : "—",
    canAlignRef,
    csvStandardResults: csvStdResults,
    csvExportResults: csvExportResults,
    countingMode,
  });

  // Validate the CPR actually printed on each day. A synthetic weighted
  // period average drops spend on zero-result days and is not shown in this deck.
  for (const day of input.report.dayRows) {
    if (!day.hasData) continue;
    const timestamp = Date.parse(day.dateIso ? `${day.dateIso}T00:00:00Z` : `${day.fullMonthLabel || day.monthLabel} 00:00:00 GMT`);
    if (!Number.isFinite(timestamp)) { checks.push({ metric: "Date", scope: day.monthLabel, reportDisplay: day.monthLabel, csvDisplay: "A valid CSV day", status: "mismatch" }); continue; }
    const iso = new Date(timestamp).toISOString().slice(0, 10);
    const source = filterNreRowsByDateRange(rowsInRange, { startIso: iso, endIso: iso });
    day.resultColumns.forEach((column, index) => {
      const results = sumResultsForLabelFromRawDailyRows(source, objectiveMap, column.label, countingMode);
      const spend = attributedSpendForLabelFromRawDailyRows(source, objectiveMap, column.label, countingMode);
      const cpr = objectiveRate(spend, results, column.label) ?? 0;
      checks.push(...scopedChecks({
        scope: day.fullMonthLabel || day.monthLabel, currencySymbol: input.currencySymbol,
        reportSpend: parseCellNum(day.spend), csvSpend: sumSpend(source as MetricRow[]), reportSpendDisplay: day.spend,
        resultLabel: column.label, costLabel: column.costLabel, reportResults: parseCellNum(column.value), csvResults: results, reportResultsDisplay: column.value,
        reportCpr: parseCellNum(column.cprValue), csvCpr: cpr, reportCprDisplay: column.cprValue,
        cprReportSpend: spend, cprCsvSpend: spend, skipSpendCheck: index > 0,
        csvStandardResults: sumResultsForLabelFromRawDailyRows(source, objectiveMap, column.label, "standard"),
        csvExportResults: sumResultsForLabelFromRawDailyRows(source, objectiveMap, column.label, "meta-csv-export"), canAlignRef, countingMode,
      }));
    });
  }
  const periodRates=combinedCtrCpcFromRows(rowsInRange as MetricRow[]);
  for (const metric of input.report.presentation?.summaryPages.flat() ?? []) {
    let expected:number|null|undefined;
    let tolerance=.02;
    if(metric.key==="spend"){expected=csvSpend;tolerance=.51;}
    else if(metric.key==="impressions")expected=rowsInRange.reduce((sum,row)=>sum+parseCellNum(row.impressions),0);
    else if(metric.key==="ctr")expected=periodRates.ctr;
    else if(metric.key==="cpc_all")expected=periodRates.cpc;
    else if(metric.key==="reach"){expected=dailyPeriodReach(rowsInRange);tolerance=.51;}
    else {
      const column=input.report.tableHeaderLabels.resultColumns.find(column=>dailyObjectiveMetricKey("objective_results",column.label)===metric.key || dailyObjectiveMetricKey("objective_cost",column.label)===metric.key);
      if(column){
        const results=sumResultsForLabelFromRawDailyRows(rowsInRange,objectiveMap,column.label,countingMode);
        const spend=attributedSpendForLabelFromRawDailyRows(rowsInRange,objectiveMap,column.label,countingMode);
        expected=column.label==="REACH"?null:metric.key.startsWith("objective_results:")?results:objectiveRate(spend,results,column.label);
      }
    }
    if(expected===undefined)continue;
    const unavailable=metric.value==="N/A"||metric.value==="—";
    const ok=expected===null?unavailable:closeEnough(parseCellNum(metric.value),expected,tolerance);
    checks.push({metric:metric.label,scope:"Selected period totals",reportDisplay:metric.value,csvDisplay:expected===null?"N/A":String(expected),status:ok?"ok":"mismatch"});
  }
  return finalizeVerificationResult({ checks, primaryResultLabel: col.label, canAlignRef, countingMode });
}
