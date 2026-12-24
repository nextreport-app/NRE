import { hasCompleteComparisonReach } from "./csv-metric-evidence";
import { detectCsvCurrency } from "./csv-currency";
import { prepareMonthlyCsvFacts } from "./monthly-csv-grain";
/**
 * NRE v1 — Pillar 5: pre-generation validation.
 * "Before creating a single slide, validate the uploaded CSV... show clear
 * error messages if validation fails — never generate a broken report
 * silently." (claude_code_webapp_prompt.md)
 *
 * This has no direct Apps Script equivalent (the original just let a broken
 * upload throw mid-generation) — it's new, spec-driven guardrail logic that
 * runs before buildReportData() is ever called.
 */

import type { ColumnMap, NreRow } from "./columns";
import { csvHasDailyGranularity, getRowDate } from "./columns";
import { parseDate } from "./dates";
import type { Platform } from "./google-columns";
import { adsManagerName } from "./platform-reporting";
import {
  brokenSpendExportMessage,
  classifyCsvSpendDelivery,
  noDeliveryWarningMessage,
} from "./csv-spend-delivery";
import { detectBlankCsvMetricLabels } from "./csv-zero-metric-guidance";
import { sourceNumericIssues, duplicateDailyFacts } from "./source-contract";
import {
  detectMetaCsvExportProfile,
  metaCsvExportImportHint,
  normalizeMetaCampaignsTableToAdsReportingShape,
  type MetaCsvExportProfile,
} from "./meta-csv-export-profile";

export type { MetaCsvExportProfile };

export interface ValidationIssue {
  field: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  /**
   * True whenever the NO_DATA_ROWS_MESSAGE error above was the reason this
   * CSV failed validation — as opposed to a genuinely malformed file
   * (missing columns, bad date range, etc.). Lets callers (the analyze/
   * preview/generate routes) offer a Previous Month Summary report instead
   * of the hard error, when the client has Previous Month Data on file —
   * see report-upload-wizard.tsx's PreviousMonthSummaryOption. Never true
   * alongside `valid: true` — this is strictly a reason-for-failure flag,
   * not an independent "campaigns look empty" heuristic (a valid CSV with
   * real rows but $0 spend everywhere is deliberately NOT flagged here; see
   * the "Campaigns Paused" cover-slide feature, which already handles that
   * case on its own terms further downstream in report-data.ts).
   */
  noCampaignData: boolean;
  /** Set for Meta uploads — Ads Reporting vs Campaigns-screen CSV shape. */
  metaCsvExportProfile?: MetaCsvExportProfile;
}

const MAX_RANGE_DAYS_STANDARD = 90;
/** Multi-Month Historical reports need up to 12 complete calendar months in one CSV. */
const MAX_RANGE_DAYS = 366;
const FUTURE_GRACE_DAYS = 1; // small allowance for timezone edge effects at the CSV's export boundary

/**
 * Shown whenever the CSV has no usable data rows at all — either the file
 * is genuinely empty below the header, or every row is missing a campaign
 * name/date (see the two "rows"-field pushes below). Structured as a
 * paragraph, a bulleted list of likely causes, then a numbered action list
 * — the wizard renders this one specially (an amber warning box, not the
 * generic red error list) because "here's what probably happened and what
 * to do about it" is a real, actionable step for the user, not just a
 * malformed-file error.
 */
export function noDataRowsMessage(platform: Platform = "META"): string {
  const manager = adsManagerName(platform);
  return (
    "Your CSV contains no campaign data. This usually happens when:\n\n" +
    "• Campaigns had zero delivery during the selected date range\n" +
    "• The wrong date range was selected when downloading\n" +
    "• Campaigns were not active during this period\n\n" +
    "What to do:\n\n" +
    `1. Check ${manager} to confirm your campaigns were active during this period\n` +
    "2. Try downloading the CSV again with the correct date range\n" +
    "3. If campaigns were truly inactive for the entire period, no report can be generated as there is no data to show"
  );
}

/** @deprecated Prefer noDataRowsMessage(platform) — kept for existing tests. */
export const NO_DATA_ROWS_MESSAGE = noDataRowsMessage("META");

/**
 * `headers` is the raw, as-parsed header row (from parseCsvText). It isn't
 * used for any pass/fail decision — only to build a diagnostic message when
 * column detection fails, since "no Campaign name column found" is useless
 * for self-diagnosis if the actual parsed headers never surface anywhere.
 * A single garbled/glued-together header (wrong delimiter, a title row
 * mistaken for the header row, an encoding issue) fails EVERY structural
 * check at once — this makes that failure mode visible immediately instead
 * of requiring a round trip to ask "what did the server actually see?".
 */
export function validateMtdDailyCsv(
  colMap: ColumnMap,
  rows: NreRow[],
  now: Date = new Date(),
  headers: string[] = [],
  platform: Platform = "META",
  metaCustomConversionResultTypes?: import("./meta-result-indicator").MetaCustomConversionResultTypeLookup,
  reportType?: string,
): ValidationResult {
  const manager = adsManagerName(platform);
  const spendColumnHint =
    platform === "GOOGLE" ? "Cost" : platform === "TIKTOK" ? "Cost or Amount spent" : "Amount Spent";
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const currency = detectCsvCurrency(headers, rows);
  if (currency.error) errors.push({ field: "currency", message: currency.error });
  const periodInput = platform === "META" ? prepareMonthlyCsvFacts(rows) : { aggregate: false, errors: [] };
  const allowMonthlyTotals = reportType === "MONTHLY" || reportType === "HISTORICAL";
  if (periodInput.aggregate && (allowMonthlyTotals || csvHasDailyGranularity(rows))) for (const message of periodInput.errors) errors.push({ field: "monthly_grain", message });
  let metaCsvExportProfile: MetaCsvExportProfile | undefined;
  if (platform === "META" && rows.length > 0) {
    metaCsvExportProfile = detectMetaCsvExportProfile(colMap, rows, headers);
    normalizeMetaCampaignsTableToAdsReportingShape(rows, metaCsvExportProfile, metaCustomConversionResultTypes);
    const importHint = metaCsvExportImportHint(metaCsvExportProfile);
    if (importHint) {
      warnings.push({ field: "meta_csv_export", message: importHint });
    }
  }

  if (!colMap.campaign_name) {
    errors.push({
      field: "campaign_name",
      message:
        "Your CSV is missing the Campaign Name column which is required. Please ensure Campaign Name is included in your download.",
    });
  }
  if (!colMap.spend) {
    errors.push({
      field: "spend",
      message: `Your CSV is missing the ${spendColumnHint} column. Please add it to your column selection in ${manager} and re-download.`,
    });
  }
  const hasDateColumn =
    !!colMap.date_start ||
    !!colMap.date_end ||
    rows.some((r) => !!getRowDate(r));
  if (!hasDateColumn) {
    errors.push({
      field: "date",
      message: 'No date column found (expected a "Day", "Date", or "Reporting starts/ends" column).',
    });
  } else if (!csvHasDailyGranularity(rows) && !(periodInput.aggregate && allowMonthlyTotals)) {
    // No per-row Day/Date and no equal Reporting starts/ends pairs (Campaigns
    // table + Breakdown: Day uses the latter). File-wide reporting ranges
    // only → weekly/monthly-style totals.
    errors.push({
      field: "date_granularity",
      message: `Your CSV looks like weekly or monthly totals, not daily rows. Re-export with day-level data: ${manager} → Reports → Export table data (Time breakdown: Day), or Campaigns → filter rows → Breakdown: Day → export.`,
    });
  }
  if (!colMap.results) {
    errors.push({
      field: "results",
      message:
        "Your CSV is missing the Results column. Without it NextReport cannot build result counts. Please add Results (and Result Type when available) and re-download. See our Download Guide for the recommended column list.",
    });
  } else if (
    platform === "META" &&
    !colMap.result_type &&
    csvHasDailyGranularity(rows) &&
    metaCsvExportProfile?.kind !== "campaigns_table"
  ) {
    warnings.push({
      field: "result_type",
      message: "No Result Type column — confirm each campaign’s objective on the Campaigns step.",
    });
  }

  // All four structural checks failing together almost always means the
  // header row itself wasn't split into columns correctly (wrong delimiter
  // auto-detected, a title/summary line above the real header row, a stray
  // encoding artifact) rather than genuinely missing columns — surface what
  // was actually parsed so that's diagnosable without guessing.
  if (errors.length === 4) {
    const preview = headers.length
      ? headers.map((h) => JSON.stringify(h)).join(", ")
      : "(none — the header row did not parse into any columns)";
    errors.push({
      field: "diagnostic",
      message: `Detected ${headers.length} column header(s): ${preview}. If this doesn't match your file's actual columns, the CSV likely isn't being split into columns correctly (check the delimiter, or whether a title/summary row precedes the real header row).`,
    });
  }

  if (rows.length === 0) {
    errors.push({ field: "rows", message: noDataRowsMessage(platform) });
    return { valid: false, errors, warnings, noCampaignData: true, metaCsvExportProfile };
  }

  const normalizedHeaders = headers.map(header => header.trim().toLowerCase()).filter(Boolean);
  if (new Set(normalizedHeaders).size !== normalizedHeaders.length) errors.push({ field: "headers", message: "Duplicate CSV column names make values ambiguous. Export each metric once." });
  for (const message of sourceNumericIssues(rows, colMap, platform)) errors.push({ field: "numeric_value", message });
  const invalidDates = rows.filter(row => row.campaign_name?.trim() && (!getRowDate(row) || !parseDate(getRowDate(row))));
  if (invalidDates.length) errors.push({ field: "date", message: `${invalidDates.length} campaign record(s) have missing or invalid calendar dates. Correct these source records before generating a report.` });
  const idsByName = new Map<string, Set<string>>();
  for (const row of rows) {
    const raw = Object.fromEntries(Object.entries(row._raw).map(([key, value]) => [key.trim().toLowerCase(), value.trim()]));
    for (const [name, id] of [[row.campaign_name, raw["campaign id"]], [`${row.campaign_name}/${row.ad_set_name}`, raw["ad set id"]]]) {
      if (!name || !id) continue;
      const key = name.trim().toLowerCase();
      const ids = idsByName.get(key) ?? new Set<string>(); ids.add(id); idsByName.set(key, ids);
    }
  }
  if ([...idsByName.values()].some(ids => ids.size > 1)) errors.push({ field: "entity_identity", message: "Different campaign/ad-set IDs share a name in this export. They cannot be safely merged by name; give those entities distinct names or export them separately." });
  // Audience views have a different row identity from the standard daily import.
  // Do not call legitimate segment rows duplicates, or silently discard the dimension.
  const audienceHeaders = platform === "META" ? headers.filter(header =>
    /^(age|gender|country|region|placement|platform|publisher[ _]platform|platform[ _]position)$/i.test(header.trim()) &&
    rows.some(row => !!row._raw?.[header]?.trim())
  ) : [];
  if (audienceHeaders.length) errors.push({
    field: "audience_breakdown",
    message: `This export contains audience breakdowns (${audienceHeaders.join(", ")}). Upload this file on Import to create an audience-only report, or use Day breakdown without audience dimensions for standard performance slides.`,
  });
  if (platform === "META" && audienceHeaders.length === 0 && csvHasDailyGranularity(rows)) {
    const duplicates = duplicateDailyFacts(rows);
    if (duplicates.length) errors.push({ field: "duplicate_rows", message: `Duplicate campaign/ad-set/ad/day records: ${duplicates.join("; ")}. Export one daily grain without overlapping totals or additional breakdowns.` });
  }

  // A row is usable once it has a campaign name and a resolvable date — that
  // alone is enough to place it on the right slide, in the right week. Every
  // metric column (spend, results, reach, ...) is deliberately NOT required
  // to be non-empty here: a campaign that's paused, just launched, or spent
  // $0 in the selected period legitimately has blank/zero metrics for every
  // row, and the engine already renders that correctly (zero-value metric
  // cards, the "Campaigns Paused" cover/summary text) — this validator's
  // only job is to reject a CSV it genuinely can't place on a slide at all.
  const nonEmptyCampaignRows = rows.filter((r) => (r.campaign_name || "").trim() !== "");
  if (nonEmptyCampaignRows.length === 0) {
    errors.push({ field: "campaign_name", message: "Every row has an empty campaign name." });
  }

  const usableRows = nonEmptyCampaignRows.filter((r) => !!getRowDate(r));
  const noUsableDatedRows = nonEmptyCampaignRows.length > 0 && usableRows.length === 0;
  if (noUsableDatedRows) {
    errors.push({ field: "rows", message: noDataRowsMessage(platform) });
  }

  // Date range sanity — skip if we already know there's no usable date column.
  if (hasDateColumn) {
    let minTs: number | null = null;
    let maxTs: number | null = null;
    rows.forEach((row) => {
      const d = parseDate(getRowDate(row));
      if (!d) return;
      const ts = Date.UTC(d.year, d.month - 1, d.day);
      if (minTs === null || ts < minTs) minTs = ts;
      if (maxTs === null || ts > maxTs) maxTs = ts;
    });

    if (minTs === null || maxTs === null) {
      errors.push({ field: "date", message: "Could not parse any dates in the date column." });
    } else {
      const todayTs = new Date(now.toISOString().split("T")[0] + "T00:00:00Z").getTime();
      const futureLimitTs = todayTs + FUTURE_GRACE_DAYS * 24 * 60 * 60 * 1000;
      if (maxTs > futureLimitTs) {
        errors.push({
          field: "date",
          message: "The CSV contains dates in the future. Re-export the report for the correct date range.",
        });
      }
      const spanDays = (maxTs - minTs) / (24 * 60 * 60 * 1000);
      if (spanDays > MAX_RANGE_DAYS) {
        errors.push({
          field: "date",
          message: `The date range spans ${Math.round(spanDays)} days — max ${MAX_RANGE_DAYS} days (about 12 months). Shorten the export or split into smaller reports.`,
        });
      } else if (spanDays > MAX_RANGE_DAYS_STANDARD) {
        warnings.push({
          field: "date",
          message: `The date range spans ${Math.round(spanDays)} days. For weekly/monthly reports use a single-month export (≤${MAX_RANGE_DAYS_STANDARD} days). For May–August-style requests, choose Multi-Month Historical Report on Step 5.`,
        });
      }
    }
  }

  if (platform === "META" && colMap.spend) {
    const spendDelivery = classifyCsvSpendDelivery(colMap, rows, platform);
    if (spendDelivery === "broken_export") {
      errors.push({
        field: "spend",
        message: brokenSpendExportMessage(platform),
      });
    } else if (spendDelivery === "no_delivery") {
      warnings.push({
        field: "spend",
        message: noDeliveryWarningMessage(),
      });
    }
  }

  if (platform === "META") {
    const blankMetrics = detectBlankCsvMetricLabels(colMap, rows, platform);
    if (reportType === "COMPARISON") {
      const incompleteReach = !hasCompleteComparisonReach(rows);
      if (incompleteReach) {
        warnings.push({
          field: "metrics",
          message: "Some rows have no Reach value. The comparison shows N/A for reach in affected campaigns and periods. Include Reach for every row to compare it.",
        });
      }
      const review = blankMetrics.filter(label => label !== "Reach" || !incompleteReach);
      if (review.length) {
        warnings.push({
          field: "metrics",
          message: `Check ${review.join(", ")} in ${manager}. The export shows delivery but has no positive values in these columns.`,
        });
      }
    } else if (blankMetrics.length > 0) {
      warnings.push({
        field: "metrics",
        message:
          blankMetrics.length === 1
            ? `${blankMetrics[0]} is blank on every row while your file has delivery data — it will show as 0 on slides until you re-export from ${manager} with that column populated (Reports → Export table data, Day breakdown).`
            : `These columns are blank on every row while your file has delivery data — they will show as 0 on slides: ${blankMetrics.join(", ")}. Re-export from ${manager} (Reports → Export table data, Day breakdown).`,
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    noCampaignData: noUsableDatedRows,
    metaCsvExportProfile,
  };
}
