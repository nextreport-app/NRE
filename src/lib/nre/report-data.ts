import { hasCompleteComparisonReach } from "./csv-metric-evidence";
import { comparisonClientNarrative } from "./report-client-narrative";
import { isLaunchReportTypeEnabled } from "../meta-launch-scope";
import { apiQueryCoverage } from "./api-query-coverage";
import { previousCompleteMonth } from "./report-period-selection";
import { orderSlidesBySpend } from "./slide-spend-order";
import { comparisonPeriodDescription } from "./comparison-period-description";
import { buildComparisonExtraMetrics, type ComparisonExtraMetric } from "./comparison-extra-metrics";
/**
 * NRE v1 — report data orchestrator.
 * Ports the pure-data-computation half of generateWeeklyReport() (and
 * fillPeriodSlide_ / fillMTDRow_ / fillCoverExtras_ / addVisualScorecardSlide_'s
 * data-prep) from meta_ads_report_v4.js into a single serialisable object.
 * Slide rendering (task 6) and AI prompt writing (task 7) consume this output
 * — this module does no I/O and no PPTX/AI concerns.
 *
 * Scope note: NextReport v1 only supports the spec's "Recommended" single
 * MTD-Daily-CSV download workflow (see claude_code_webapp_prompt.md), not the
 * separate legacy Weekly-CSV-tab fallback the Apps Script also supported —
 * so `splitMtdDaily` is always the ingestion path, matching the tested and
 * currently-used configuration.
 *
 * One intentional bug fix vs the source: writeInsights_() in the Apps Script
 * reads `resultsNum` (for the AI-prompt "cost per result" value on CAMPAIGN
 * SUMMARY slides only) one line before it is assigned, so that value is
 * always 0 → the AI prompt always sees cpr "—" for combined/campaign slides
 * regardless of actual performance. That never affects the slide's own
 * displayed METRIC_CPR (a separate, correctly-computed value) — only the
 * text fed to the AI. We reuse the already-correct display value instead of
 * reproducing the use-before-assignment bug.
 */

import type { AggRow } from "./aggregate";
import { splitMtdDaily, aggregateRows } from "./aggregate";
import {
  aggregateReach,
  isEstimatedReach,
  aggregateReachAcrossCampaigns,
  type ReachAggregationOptions,
} from "./reach-aggregation";
import type { MetaCampaignPeriodReachMaps } from "./campaign-period-reach-maps";
import { adSetKey } from "./ad-sets";
import { mergeComparisonPeriodRows } from "./comparison-coverage";
import { filterRowsByCampaigns } from "./campaigns";
import { getRowDate, hasRealRowDate, type NreRow } from "./columns";
import type { DateRangeIso } from "./date-range";
import {
  campaignStatusIndicator,
  deliveryStatusIndicator,
  isActiveDeliveryStatus,
  isArchivedDeliveryStatus,
  type DeliveryStatusIndicator,
} from "./delivery-status";
import { buildChartSnapshotKpis, type ChartSnapshotKpis } from "./chart-snapshot-kpis";
import {
  getCalendarDateInTimezone,
  getDateRangeShortLabel,
  getDateRangeAbbrLabel,
  getComparisonPeriodLabel,
  formatDateUS,
  getMonthName,
  getMonthAbbrName,
  parseDate,
} from "./dates";
import { REPORT_ENGINE_VERSION, type ReportCalculationContext } from "./calculation-context";
import { fmtCurrency, fmtCurrency2dp, fmtNumber, fmtResultCount, fmtPercent, parseCellNum } from "./format";
import { calculateAccountHealth } from "./health";
import {
  buildCampaignObjectiveMap,
  aggregateObjectiveRows,
  groupResultsByCampaignObjective,
  normalizeCampaignName,
  type ResultLabels,
} from "./objective";
import type { ResultCountingMode } from "./meta-csv-export-counting";
import type { MetricRow } from "./types";
import type { DynamicMetricValue } from "./dynamic-metrics";
import { buildGoogleCampaignTypeMap, detectGoogleObjectiveKey, type GoogleObjectiveKey } from "./detect-objective";
import {
  metricsDictionaryPlatform,
  slotAssignmentPlatform,
  googleSlideObjectiveLabels,
  googleComparisonObjectiveTotals,
} from "./platform-reporting";
import {
  buildGoogleSlots,
  buildMetaSlots,
  buildSlotsFromSelection,
  filterMetricsForCampaignObjective,
  objectiveKeyFor,
  stripNeverKeys,
  type CampaignObjectiveRef,
  type MetaSlotBaseline,
} from "./slot-assignment";
import { listAvailableMetrics, objectiveMetricKeys, splitMetricsForSlides, type AvailableMetric, type SelectedMetric } from "./available-metrics";
import { findMetaMetricByKey } from "./meta-dictionary";
import { detectAdNameColumn } from "./ad-level";
import { buildCreativeReportSections, filterRawRowsToRange, type CreativeReportSections } from "./creative-report-data";
import {
  capCalendarRangeEndToData,
  capRangeToData,
  computeActualDataRangeInWindow,
  computeCsvDateBounds,
  computeCreativeRangeIso,
  computeMtdRangeIso,
  resolveStandardChartRange,
  computeQuarterRangeIso,
  computeWeeklyRangeOptions,
  computeYtdRangeIso,
  filterNreRowsByDateRange,
  toIsoDate,
} from "./date-range";
import { buildBudgetSummary } from "./budget-pacing";
import { createPlatformReportAdapter } from "./report-engine/platform-adapter";

/** Rebuild the campaign's 8 (or N) chips in the order the wizard posted, not account-union order. */
function metricsInOverrideOrder(override: string[], selected: SelectedMetric[]): SelectedMetric[] {
  return override
    .map((key) => {
      const fromSelection = selected.find((m) => m.key === key);
      if (fromSelection) return fromSelection;
      const entry = findMetaMetricByKey(key);
      if (!entry?.label || !entry.format) return undefined;
      return {
        key: entry.key,
        label: entry.label,
        format: entry.format,
        csvName: entry.csvName,
        perUnitOf: entry.perUnitOf,
        perUnitScale: entry.perUnitScale,
      } satisfies SelectedMetric;
    })
    .filter((m): m is SelectedMetric => !!m);
}

/** Re-exported from dynamic-metrics.ts (its canonical home) so existing `import { DynamicMetricValue } from "./report-data"` call sites keep working. */
export type { DynamicMetricValue };

// ─────────────────────────── Public types ──────────────────────────────────

export interface SlideMetrics {
  spend: string;
  reach: string;
  impressions: string;
  results: string;
  ctr: string;
  cpr: string;
  cpc: string;
}

export interface AiContext {
  entityLabel?: "campaign" | "ad set" | "ad group";
  reachEstimated?: boolean;
  ctx: string;
  /** The reporting window as a plain human-readable range (e.g. "July 13 - July 19") — the AI prompt's {date_range} field. Unlike the slide's own dateRangeLine, never has the "\nAd Frequency: ..." suffix appended. */
  dateRange: string;
  spend: string;
  reach: string;
  impressions: string;
  results: string;
  cpr: string;
  ctr: string;
  cpc: string;
  /** Cost per 1,000 impressions (spend / impressions * 1000), formatted with the account's currency symbol — "—" when impressions are 0. Used by prompts.ts's Reach/Awareness-specific summary prompt and fallback templates (a Reach campaign's own costLabel is already "COST PER 1K REACH", a different metric from CPM). */
  cpm: string;
  resultLabel: string;
  costLabel: string;
  freq: number;
  resultsNum: number;
  hasResults: boolean;
  /** Raw spend for this slide (same value `spend` formats for display). Used to choose whether an AI next-step selection is useful; zero spend alone does not establish a pause. */
  spendNum: number;
  /** True when the CSV's own delivery_status column reports this campaign/ad set as Paused/Inactive (see delivery-status.ts) — independent of spendNum, which can still be nonzero for a campaign paused partway through the week. Always false for Google Ads (no delivery-status detection there). Retained as source status metadata; the commentary contract does not infer historical pause timing from it. */
  isInactive: boolean;
}

export interface CampaignSlideData {
  kind: "campaign";
  campaignName: string;
  /** Multi-Month Historical — month-level totals slide (all campaigns combined). */
  isMonthTotal?: boolean;
  resultLabel: string;
  costLabel: string;
  metrics: SlideMetrics;
  dateRangeLine: string;
  avgFreq: number;
  ai: AiContext;
  /** Small "Paused"/"Inactive" tag next to the campaign name; null when active or the CSV has no delivery-status data. */
  statusIndicator: DeliveryStatusIndicator;
  /**
   * The campaign template's 8 fixed card slots — automatically assigned by
   * the engine (slot-assignment.ts's buildMetaSlots) when the wizard's
   * Metric Review step is skipped, or built from the wizard's own
   * `selectedMetrics` (BuildReportDataInput) when it isn't. Always exactly
   * 8 entries, in physical slot order 1-8; see pptx/fill-tags.ts's
   * buildCampaignOrAdSetSlideXml, which maps each entry straight onto the
   * template's corresponding card position.
   */
  dynamicMetrics: (DynamicMetricValue | null)[];
  /** All cards beyond the first eight, stored flat for archive compatibility.
   * Renderers balance these across dedicated adaptive metric pages. */
  additionalMetricsSlide?: (DynamicMetricValue | null)[];
  /** Multi-Month Historical reports — replaces the default report-type header on this slide (e.g. "YOUR MAY PERFORMANCE REPORT"). */
  performanceHeader?: string;
}

export interface AdSetSlideData {
  performanceHeader?: string;
  kind: "adset";
  campaignName: string;
  adSetName: string;
  resultLabel: string;
  costLabel: string;
  metrics: SlideMetrics;
  dateRangeLine: string;
  rowFreq: number;
  ai: AiContext;
  /** Small "Paused"/"Inactive" tag next to the ad set name; null when active or the CSV has no delivery-status data. */
  statusIndicator: DeliveryStatusIndicator;
  /** See CampaignSlideData.dynamicMetrics. */
  dynamicMetrics: (DynamicMetricValue | null)[];
  /** See CampaignSlideData.additionalMetricsSlide. */
  additionalMetricsSlide?: (DynamicMetricValue | null)[];
}

export type SlideData = CampaignSlideData | AdSetSlideData;

export interface ChartCampaignData {
  name: string;
  spend: number;
  results: number;
  cpr: number;
  avgCtr: number;
  resLabel: string;
  cprLabel: string;
  isActive: boolean;
  /** Small on-chart label ("Paused"/"Inactive") shown under the campaign name when not active; null when active or the CSV has no delivery-status data. */
  statusIndicator: DeliveryStatusIndicator;
}

/** Account-level KPI row on the combined MTD overview slide. All values are MTD-only. */
export type { ChartSnapshotKpis, ChartSnapshotObjective } from "./chart-snapshot-kpis";
export { buildChartSnapshotKpis, CHART_SNAPSHOT_OBJECTIVE_CAP } from "./chart-snapshot-kpis";

export interface ChartSlideData {
  /** @deprecated Kept for share-edit compatibility — use reportType and periodSubLabel for the actual chart window. */
  periodLabel: "MTD" | "Weekly" | "Last30";
  campaigns: ChartCampaignData[];
  totalAllSpend: number;
  activeCampaignCount: number;
  /** Account snapshot tiles use the same selected window as the chart campaigns. */
  snapshot: ChartSnapshotKpis;
  /** Drives the chart slide's title — see mtdMonthName. */
  reportType: ReportType;
  /** Calendar month name of the MTD data (e.g. "July"), from mtdRow.monthName. Whenever available, the chart title reads "[mtdMonthName] Campaign Performance" instead of the all-caps "MTD/WEEKLY CAMPAIGN PERFORMANCE" fallback — "MTD" is jargon clients don't recognize, and the actual month name reads clearly regardless of report type. */
  mtdMonthName: string | null;
  /**
   * The date-range component combined into the chart title's single line
   * (see chart-slide.ts's buildChartSlideXml, "[Month] Campaign Performance:
   * [periodSubLabel]") — the literal date span for a Weekly report ("July 27
   * - August 2, 2026"), or "Full Month [Year]" for a Monthly report. Empty
   * string when there's no usable date data (e.g. a paused/zero-data
   * report) — the chart slide's title then falls back to just the bare
   * "[Month] Campaign Performance" (or the all-caps MTD/WEEKLY fallback)
   * with no ": ..." suffix at all.
   */
  periodSubLabel: string;
  /** Inclusive day count backing periodSubLabel — when less than 30, the chart title drops the "Last 30 Days" prefix. */
  actualPeriodDays?: number;
}

export interface ResultColumnData {
  label: string;
  costLabel: string;
  value: string;
  cprValue: string;
}

export interface TableRowData {
  /** Daily report source date; absent on older archives and monthly rows. */
  dateIso?: string;
  /** Numeric snapshot kept separate from the presentation columns. */
  accounting?: Record<string, { spendBasis: number; resultCount: number; rate: number | null }>;
  hasData: boolean;
  monthLabel: string;
  /** Same date range as monthLabel, but never compacted to the same-month short form — always "Month D - Month D" (e.g. "August 1 - August 5"), even when both ends share a month. Used only by the MTD chart slide's own sub-line (buildReportData's periodSubLabel), which has its own year-appended format independent of the Combined Total table's own row-label styling. */
  fullMonthLabel: string;
  /** Calendar month name this row's data falls in (e.g. "July"), or null when hasData is false. Computed once here rather than re-parsed out of monthLabel's already-formatted text — used to detect when the Previous Month row and MTD row land in the same calendar month. */
  monthName: string | null;
  /**
   * Only ever set true on the Previous Month row (always false on the MTD
   * row itself — it's meaningless there, but both rows share this type).
   * True when this row's month matches the MTD row's month — e.g. a report
   * generated on the 1st, before the new month's MTD Daily CSV has any
   * real data of its own yet. Set by buildReportData once both rows exist
   * to compare, not computed here in isolation. The render layer
   * (fill-tags.ts's buildTableSlideXml) hides the MTD row entirely when
   * this is true, rather than showing two near-identical rows.
   */
  sameMonthAsCurrentMTD: boolean;
  spend: string;
  reach: string;
  impressions: string;
  ctr: string;
  cpc: string;
  /**
   * One entry per distinct objective present in this row's own data, in
   * getResultGroups' count-desc order — always at least one (a generic
   * RESULTS/COST PER RESULT placeholder when the row has no rows at all).
   * Not capped at 2: Fix 1 (product owner spec) requires every objective
   * running simultaneously to get its own column pair on the Combined
   * Total table, however many there are — a campaign mix of Link Clicks +
   * Meta Form Leads + Reach must show all three, not silently drop one.
   */
  resultColumns: ResultColumnData[];
}

export interface TableHeaderLabels {
  /** One {label, costLabel} pair per result-column the Combined Total table needs — the union of every objective present in EITHER the Period or MTD row, since both rows render under one shared header (see buildReportData's tableHeaderLabels computation for why a union, not just one row's own columns). */
  resultColumns: { label: string; costLabel: string }[];
}

export interface CoverData {
  accountName: string;
  reportDate: string;
  dateRange: string;
  healthBadge: string;
  healthScore: number;
  budgetSummary: string;
}

/**
 * Flagged when a campaign's objective was only resolved via Step 3 (data
 * values) or Step 4 (generic fallback) of the priority chain — i.e. neither
 * the CSV's result_type column nor a recognized objective-specific column
 * name gave a confident answer, so the detection is a best-effort guess.
 * Drives the amber "Objective auto-detected as ..." warning on the upload
 * wizard's preview step.
 */
export interface ObjectiveWarning {
  campaignName: string;
  detectedLabel: string;
}

/**
 * Weekly (default): campaign/ad-set slides + the MTD chart slide are built
 * from the trailing-7-day (or wizard-selected custom) window, alongside the
 * always-MTD chart and Combined Total table's 2 rows (Period + MTD).
 * Monthly: no separate weekly window at all — campaign/ad-set slides use
 * the full month-to-date data directly (same rows the MTD chart and
 * Combined Total table's MTD row already use), the cover title says
 * "MONTHLY PERFORMANCE REPORT", the health score badge says "Monthly" not
 * "Weekly", and the Combined Total table shows only its MTD row (see
 * pptx/fill-tags.ts's buildTableSlideXml).
 */
export type ReportType = "WEEKLY" | "MONTHLY" | "DAILY" | "CREATIVE" | "QUARTER" | "YTD";

/** Which ad platform this report's data came from — drives template, slots, metrics dictionary, and label differences. */
export type Platform = "META" | "GOOGLE" | "TIKTOK";

export interface ReportData {
  /** Snapshot currency used for preview, PPT rendering and asynchronous jobs. */
  currencySymbol?: string;
  calculationContext?: ReportCalculationContext;
  isPaused: boolean;
  platform: Platform;
  reportType: ReportType;
  cover: CoverData;
  campaignSlides: CampaignSlideData[];
  adSetSlides: AdSetSlideData[];
  /** Ad-level creative slides — populated when CSV includes Ad Name column. */
  creative?: CreativeReportSections | null;
  /** When true, render only cover + creative slides + legend (Creative Report tab). */
  creativeOnly?: boolean;
  metaContent?: import("./meta-report-content/types").MetaContentPresentation;
  pausedMessage: string | null;
  chart: ChartSlideData | null;
  periodRow: TableRowData;
  mtdRow: TableRowData;
  tableHeaderLabels: TableHeaderLabels;
  /** One-line Previous-month vs this-period read for the Combined Total slide / share page. */
  combinedTotalStory?: string;
  fileDateRange: string;
  objectiveWarnings: ObjectiveWarning[];
  /** Raw MTD spend total (selected campaigns, month start through yesterday) — used for cover budget pacing, distinct from chart.totalAllSpend (last 30 days). */
  mtdSpendTotal: number;
}

export interface BuildReportDataInput {
  accountName: string;
  currencySymbol: string;
  timezone: string;
  monthlyBudget: number | null;
  /** When true (and monthlyBudget set), cover slide shows budget pacing — see Client.showBudgetPacingOnCover. */
  showBudgetPacingOnCover?: boolean;
  /** Raw column-mapped rows from the "MTD Daily CSV" upload (required). */
  mtdDailyRows: NreRow[];
  /** Raw column-mapped rows from the client's optional Previous Month Data upload (previous full month) — see lib/nre/previous-month-data.ts. */
  periodRows?: NreRow[];
  /**
   * Campaign names selected in the report upload wizard's campaign-selection
   * step. Filtered out of mtdDailyRows before any aggregation or date
   * splitting — an excluded campaign never reaches the NRE engine, not just
   * hidden from the final report. `undefined`/`null` means no selection was
   * made (e.g. a client that predates the feature) — every campaign passes.
   */
  selectedCampaigns?: string[] | null;
  /**
   * Ad set composite keys (see ad-sets.ts's adSetKey) selected in the
   * wizard's ad-set-selection step, which runs right after campaign
   * selection. Unlike selectedCampaigns, this is applied ONLY to which
   * individual ad-set slides get generated (Phase A2 below) — it never
   * filters mtdDailyRows itself, so it can't touch weeklyRows/mtdRows, the
   * MTD chart, the Combined Total table, or campaign-slide totals. An
   * earlier version of this filter ran before splitMtdDaily and was removed
   * from the wizard because it silently shrank MTD totals below the real
   * account spend, misleading clients — this scoped version can't repeat
   * that. `undefined`/`null` means no selection was made — every ad set
   * (that would otherwise get a slide) keeps its slide.
   */
  selectedAdSets?: string[] | null;
  /**
   * Explicit weekly window from the wizard's date-range step — drives the
   * campaign slides, ad-set slides, and MTD chart slide. `undefined` keeps
   * the default "7 days ending yesterday" auto-computation. Never affects
   * MTD, which always covers the full reporting month regardless. Ignored
   * entirely when `reportType` is "MONTHLY" (no weekly window at all).
   */
  weeklyRange?: DateRangeIso;
  /** See the ReportType doc comment above. Defaults to "WEEKLY". */
  reportType?: ReportType;
  /** Ad name CSV header — when set, creative slides are built from primary raw rows. */
  adNameColumn?: string | null;
  /** Persisted platform for PPTX labels and share page — defaults to META. */
  platform?: Platform;
  /** Creative Performance Report — skips campaign/ad-set/chart/table slides. */
  creativeOnly?: boolean;
  now?: Date;
  /**
   * Part 3 — the wizard's optional Metric Review step output. Applies the
   * SAME metric selection uniformly to every campaign/ad-set slide in the
   * report (per-campaign customization is a Phase 2 "Coming soon" in the
   * wizard). `undefined`/empty means the step was skipped or left
   * untouched — every slide keeps the automatic per-objective 8-slot
   * assignment (slot-assignment.ts's buildMetaSlots), exactly as before
   * this field existed.
   */
  selectedMetrics?: SelectedMetric[];
  /**
   * Objective Confirmation wizard step's output — user-reviewed/corrected
   * objectives, keyed by normalized campaign name (see objective.ts's
   * normalizeCampaignName). Engine-detected objectives (via
   * buildCampaignObjectiveMap's resolveCampaignObjective, itself now backed
   * by result-type-map.ts as its first priority) are always computed first;
   * any campaign present here OVERRIDES that engine result before campaign
   * slides, ad-set slides, or the Combined Total table ever read from
   * campaignObjectiveMap — so a user correction is guaranteed to reach
   * every one of those consumers uniformly, since they all already read
   * from that single map (see Step 0 below). `undefined`/empty means the
   * step was skipped or left untouched — every campaign keeps its
   * engine-detected objective, exactly as before this field existed.
   */
  campaignObjectives?: Record<string, ResultLabels>;
  /**
   * Objective Confirmation memory cache (see objective-cache.ts) — every
   * campaign this client has ever confirmed on a PRIOR report's Objective
   * Confirmation step, keyed by normalized campaign name. Consulted ONLY
   * for a campaign's Previous Month row, and only as a fallback for a
   * campaign present in Previous Month Data but ABSENT from the current
   * month's CSV (so campaignObjectives/campaignObjectiveMap above has no
   * entry for it at all) — a campaign the CURRENT report can already
   * resolve keeps that fresher answer; see previousMonthObjectiveMap's own
   * merge logic below for the exact priority order. `undefined`/empty means
   * no campaign has ever been confirmed for this client (or the cache was
   * reset) — every Previous-Month-only campaign keeps its own
   * independently-resolved objective, exactly as before this cache existed.
   */
  objectiveCache?: Record<string, ResultLabels>;
  /**
   * Step 4's optional Per Campaign Customisation — a user has explicitly
   * removed one or more cards from a SPECIFIC campaign's own slide (never
   * shown/editable per-ad-set; an ad-set slide always inherits its PARENT
   * campaign's own override, same "Step 0 single source of truth" rule
   * campaignObjectives already follows). Keyed by normalized campaign name
   * (objective.ts's normalizeCampaignName), each value is the FINAL list of
   * metric keys (from `selectedMetrics`) to show on that campaign's slide —
   * a hard override that replaces the automatic
   * filterMetricsForCampaignObjective narrowing entirely for that campaign,
   * not an additional filter layered on top of it, so a user's explicit
   * per-campaign choice is never silently re-narrowed by the objective
   * logic. A campaign absent from this map keeps the automatic per-objective
   * filtering, exactly as before this field existed. `undefined`/empty
   * means the section was never opened — every campaign behaves exactly as
   * before this field existed. Meta only, matching campaignObjectives'/
   * selectedMetrics' own scope — Google's simpler, single-objective
   * pipeline (google-report-data.ts) has no per-campaign concept to
   * override.
   */
  campaignMetricOverrides?: Record<string, string[]>;
  /** Sum results using Meta export column rules when engine and CSV export disagree. */
  alignResultsWithCsvExport?: boolean;
  /** Meta campaign-level period reach (Ads Manager) keyed by report date windows. */
  metaCampaignPeriodReach?: MetaCampaignPeriodReachMaps;
}

// ─────────────────────────── Helpers ───────────────────────────────────────



export { impliedClicks } from "./ctr-cpc";
import { combinedCtrCpcFromRows, impliedClicks } from "./ctr-cpc";

function rowFrequency(row: MetricRow): number {
  const explicit = parseCellNum(row.frequency);
  if (explicit > 0) return explicit;
  const reach = parseCellNum(row.reach);
  return reach > 0 ? parseCellNum(row.impressions) / reach : 0;
}

/** Cost per 1,000 impressions (spend / impressions × 1000) — feeds AiContext.cpm, the Reach/Awareness-specific summary prompt's own primary cost metric (distinct from a Reach campaign's costLabel, "COST PER 1K REACH", which divides by reach instead). Exported for google-report-data.ts's own AiContext construction (Google Ads has no Reach objective, but AiContext.cpm is a required field on the shared type either way). */
export function fmtCpm(spend: number, impressions: number, currencySymbol: string): string {
  return impressions > 0 ? fmtCurrency2dp((spend / impressions) * 1000, currencySymbol) : "—";
}

/** Exported for share-report.ts, which needs the same "Ad Frequency: X.Xx avg [⚠️ High]" text (minus the leading "\n") for the public share page's campaign/ad-set date-range line. */
export function freqLine(freq: number): string {
  if (freq <= 0) return "";
  return "\nAd Frequency: " + freq.toFixed(1) + "x avg" + (freq > 3.5 ? " ⚠️ High" : "");
}

/** Cover stamp under the client name — the day the report is generated/presented (client TZ), not the CSV's last data day (that lives in dateRange). */
function formatCoverReportDate(_rows: NreRow[], now: Date, timezone: string): string {
  const today = getCalendarDateInTimezone(now, timezone);
  return `${String(today.month).padStart(2, "0")}-${String(today.day).padStart(2, "0")}-${today.year}`;
}

/** MTD table label end — calendar yesterday capped to the latest day in this row set. */
function mtdLabelEndIso(mtdCalendarRange: DateRangeIso, rawEnd: string): string {
  if (!rawEnd) return mtdCalendarRange.endIso;
  const endFromRows = parseDate(rawEnd);
  const endFromCal = parseDate(mtdCalendarRange.endIso);
  if (!endFromRows || !endFromCal) return mtdCalendarRange.endIso;
  const rowTs = Date.UTC(endFromRows.year, endFromRows.month - 1, endFromRows.day);
  const calTs = Date.UTC(endFromCal.year, endFromCal.month - 1, endFromCal.day);
  return rowTs <= calTs ? toIsoDate(endFromRows) : mtdCalendarRange.endIso;
}

/** Fix 3 (round 4)/Fix 2 (round 5) — "Jul 1 - 31" for a same-month, multi-day range; "Sep 1 - 2" for early MTD. Falls back to getDateRangeAbbrLabel when the range crosses a calendar month boundary. Exported for google-report-data.ts's own Combined Total table row. */
export function compactSameMonthRangeLabel(rawStart: string, rawEnd: string, monthName: string | null): string {
  const s = parseDate(rawStart);
  const e = parseDate(rawEnd);
  const abbr = getMonthAbbrName(rawStart) ?? (monthName ? monthName.slice(0, 3) : null);
  if (!s || !abbr) return "Previous Month";
  if (!e || (s.day === e.day && s.month === e.month && s.year === e.year)) return `${abbr} ${s.day}`;
  if (s.month === e.month && s.year === e.year) return `${abbr} ${s.day} - ${e.day}`;
  return getDateRangeAbbrLabel(rawStart, rawEnd);
}

/**
 * Shared computation for the Period row and the MTD row of the 10-column
 * table. `isMtdRow` marks the MTD-Daily-CSV row, which is per-day data, and
 * drives the month label getting an " MTD" suffix (e.g. "Jul 1 - Jul 23
 * MTD") so it reads clearly as a partial, still-in-progress month rather
 * than a completed one like the Period row's.
 *
 * Reach uses a campaign-level observation or estimate. Cross-campaign
 * audience overlap cannot be determined from these rows. CTR/CPC are
 * recalculated from combined totals (see impliedClicks below).
 */
/** Per-row date for period labels — daily rows use Day/Date; monthly totals use Reporting starts/ends (date_start/date_end), never campaign Starts. */
function rowRangeStart(row: MetricRow): string {
  return getRowDate(row);
}

function rowRangeEnd(row: MetricRow): string {
  if (hasRealRowDate(row)) return getRowDate(row);
  return row.date_end || getRowDate(row);
}

function computeTableRow(
  rows: MetricRow[],
  currencySymbol: string,
  isMtdRow: boolean,
  objectiveMap: Map<string, ResultLabels>,
  now: Date = new Date(),
  mtdCalendarRange?: DateRangeIso,
  timezone = "UTC",
  resultCountingMode: ResultCountingMode = "standard",
  metaCampaignPeriodReach?: MetaCampaignPeriodReachMaps,
): TableRowData {
  if (!rows || rows.length === 0) {
    // Fix 5 — a zero-spend current month (no MTD Daily CSV rows fell within
    // this calendar month at all — the common case for a campaign that ran
    // last month and simply hasn't delivered since) must never look like
    // the MTD row is missing: the row still needs to show the REAL current
    // month date range, not the bare "—" placeholder below. The Previous
    // Month row (isMtdRow false) has no such requirement — an empty
    // Previous Month Data upload has no "current period" of its own to
    // synthesize, so it keeps the plain placeholder.
    if (isMtdRow) {
      const range = mtdCalendarRange ?? computeMtdRangeIso([], now, timezone);
      const monthName = getMonthName(range.startIso);
      return {
        hasData: false,
        monthLabel: compactSameMonthRangeLabel(range.startIso, range.endIso, monthName),
        fullMonthLabel: getDateRangeAbbrLabel(range.startIso, range.endIso),
        monthName,
        sameMonthAsCurrentMTD: false,
        spend: "—",
        reach: "—",
        impressions: "—",
        ctr: "—",
        cpc: "—",
        resultColumns: [{ label: "RESULTS", costLabel: "COST PER RESULT", value: "0", cprValue: "—" }],
      };
    }
    return {
      hasData: false,
      monthLabel: "—",
      fullMonthLabel: "—",
      monthName: null,
      sameMonthAsCurrentMTD: false,
      spend: "—",
      reach: "—",
      impressions: "—",
      ctr: "—",
      cpc: "—",
      resultColumns: [{ label: "RESULTS", costLabel: "COST PER RESULT", value: "0", cprValue: "—" }],
    };
  }

  let totalSpend = 0;
  let totalImpr = 0;
  let totalClicks = 0;
  let rawStart = "";
  let rawEnd = "";

  // Daily Previous Month exports carry file-wide Reporting starts/ends on
  // every row (e.g. Aug 1 - Aug 31) even when delivery only began mid-month
  // (Aug 22). When any row has a real Day/Date column, derive the label only
  // from those rows — never let the shared Reporting range pull the start
  // back to the 1st.
  const rowsForDateRange = rows.some(hasRealRowDate) ? rows.filter(hasRealRowDate) : rows;

  rowsForDateRange.forEach((row) => {
    const rowStart = rowRangeStart(row);
    const rowEnd = rowRangeEnd(row);
    if (rowStart && (!rawStart || rowStart < rawStart)) rawStart = rowStart;
    if (rowEnd && (!rawEnd || rowEnd > rawEnd)) rawEnd = rowEnd;
  });

  rows.forEach((row) => {
    const spend = parseCellNum(row.spend);
    const impr = parseCellNum(row.impressions);
    totalSpend += spend;
    totalImpr += impr;
    totalClicks += impliedClicks(row, spend, impr);
  });

  // CTR/CPC can't be summed OR simply averaged across rows — a low-volume
  // row's CTR/CPC would count exactly as much as a high-volume row's, which
  // skews the combined figure away from the true blended rate whenever rows
  // span multiple campaigns/ad sets with different volumes (the reported
  // bug). Both are instead recalculated from combined totals, the same way
  // Meta computes them in the first place: CTR (All) = total clicks / total
  // impressions × 100, CPC (All) = total spend / total clicks.
  const reachPeriodRange = mtdCalendarRange;
  const tableReachOpts: ReachAggregationOptions | undefined =
    metaCampaignPeriodReach && reachPeriodRange
      ? { metaCampaignPeriodReach, periodRange: reachPeriodRange, scope: "campaign" }
      : undefined;
  const totalReach = aggregateReachAcrossCampaigns(rows, tableReachOpts);
  const combinedCtr = totalImpr > 0 ? (totalClicks / totalImpr) * 100 : 0;
  const combinedCpc = totalClicks > 0 ? totalSpend / totalClicks : 0;

  // Every distinct objective actually DETECTED AT THE CAMPAIGN LEVEL becomes
  // its own column pair — kept if it has real spend OR a real result (an
  // objective with truly neither never occurred in this row set and earns no
  // column).
  //
  // Campaign-level, not column-level (permanent architectural fix — see
  // report-data.ts's own Step 0 and objective.ts's buildCampaignObjectiveMap
  // doc comment): groupResultsByCampaignObjective assigns each CAMPAIGN
  // exactly one objective, read from the SAME objectiveMap campaign/ad-set
  // slides use — never re-detected here — and rolls that campaign's entire
  // spend/results into that single bucket. Grouping by each ROW's own
  // resolveObjective result instead (the old getResultGroups(rows) call
  // here) let a secondary/minority signal inside one campaign (e.g. one ad
  // set read as an intermediate "landing_page_view" inside an otherwise
  // Website-Leads campaign) spawn its own phantom column, even though no
  // campaign was actually built around that objective.
  //
  // Per-objective spend tracking (reverses the earlier "reconcile with Ad
  // Spend" fix): a multi-objective account's cost-per-X must divide ONLY
  // that objective's OWN campaigns' spend, never the combined spend across
  // every objective — otherwise a Reach campaign's spend inflates a
  // completely unrelated Meta Form Leads campaign's cost-per-lead (and vice
  // versa). groupResultsByCampaignObjective already computes this correctly
  // per objective (avgCpr + totalSpend, both scoped to only that objective's
  // own campaigns); the "Ad Spend" column above is the one place the FULL
  // combined total still belongs — the overall budget view, not any single
  // objective's cost math.
  const allGroupsRaw = groupResultsByCampaignObjective(
    rows,
    objectiveMap,
    undefined,
    resultCountingMode,
    tableReachOpts,
  );
  // "RESULTS" is getResultLabels' own generic fallback bucket for a blank
  // or unrecognized result_type (not a real, nameable objective) — it must
  // never earn a zero-count-but-spend column the way a genuine objective
  // (Website Leads, Reach, ...) does; a stray untagged row with some spend
  // attached is noise, not an objective a client would recognize.
  const activeGroups = allGroupsRaw.filter((g) => g.count === null || g.count > 0 || (g.totalSpend > 0 && g.label !== "RESULTS"));
  // Every group had literally zero spend and zero results (shouldn't
  // happen with real data) — fall back to the unfiltered list rather than
  // leaving the table with zero result-column pairs, which
  // fillCombinedTotalTable requires at least one of (see table-slide.ts).
  const groupsToShow = activeGroups.length > 0 ? activeGroups : allGroupsRaw;
  // Every distinct reported objective keeps a column pair. The Combined
  // Total table grows past the template's native width rather than dropping
  // a live objective (see table-slide.ts).
  const allGroups = [...groupsToShow].sort((a, b) => b.totalSpend - a.totalSpend);

  const rawMonthLabel = rawStart ? getDateRangeAbbrLabel(rawStart, rawEnd) : "This Period";
  const monthName = rawStart ? getMonthName(rawStart) : null;

  let monthLabel = rawStart
    ? compactSameMonthRangeLabel(rawStart, rawEnd, monthName)
    : isMtdRow
      ? "This Period"
      : "Previous Month";
  let fullMonthLabel = rawMonthLabel;

  // MTD row labels use day 1 of the calendar month through yesterday (account
  // TZ), but never label a day beyond the latest row actually in this MTD set —
  // e.g. Australia/Sydney can already be "Sep 18" while UTC is still Sep 17,
  // making calendar-yesterday Sep 17 even though API/CSV data only runs through
  // Sep 16. Totals always reflect actual rows; the label must match.
  if (isMtdRow && mtdCalendarRange) {
    const calMonthName = getMonthName(mtdCalendarRange.startIso);
    const labelEndIso = mtdLabelEndIso(mtdCalendarRange, rawEnd);
    let labelStartIso = mtdCalendarRange.startIso;
    if (rows.some(hasRealRowDate) && rawStart) {
      const rowStartParsed = parseDate(rawStart);
      const calStartParsed = parseDate(mtdCalendarRange.startIso);
      if (rowStartParsed && calStartParsed) {
        const rowTs = Date.UTC(rowStartParsed.year, rowStartParsed.month - 1, rowStartParsed.day);
        const calTs = Date.UTC(calStartParsed.year, calStartParsed.month - 1, calStartParsed.day);
        if (rowTs > calTs) labelStartIso = toIsoDate(rowStartParsed);
      }
    }
    monthLabel = compactSameMonthRangeLabel(labelStartIso, labelEndIso, calMonthName);
    fullMonthLabel = getDateRangeAbbrLabel(labelStartIso, labelEndIso);
  }

  return {
    hasData: true,
    monthLabel,
    fullMonthLabel,
    monthName: isMtdRow && mtdCalendarRange ? getMonthName(mtdCalendarRange.startIso) : monthName,
    // Set false here unconditionally — buildReportData overrides this on
    // the Previous Month row specifically, once both rows exist to compare
    // months against each other (this function only ever sees one row's
    // own data at a time).
    sameMonthAsCurrentMTD: false,
    spend: fmtCurrency(totalSpend, currencySymbol),
    reach: totalReach === null ? "N/A" : fmtNumber(totalReach),
    impressions: fmtNumber(totalImpr),
    ctr: combinedCtr > 0 ? fmtPercent(combinedCtr) : "—",
    cpc: combinedCpc > 0 ? fmtCurrency2dp(combinedCpc, currencySymbol) : "—",
    accounting: Object.fromEntries(allGroups.flatMap(g => g.count === null ? [] : [
      [g.label, { spendBasis: g.totalSpend, resultCount: g.count, rate: g.count > 0 ? g.avgCpr : null }],
    ])),
    resultColumns: allGroups.map((g) => {
      if (g.count === null || g.avgCpr === null) {
        return { label: g.label, costLabel: g.costLabel, value: "N/A", cprValue: "N/A" };
      }
      // g.avgCpr is already this objective's own spend divided by its own
      // count (or, for an uncounted Reach objective — real Reach campaigns
      // rarely populate a `results` count — its own spend × 1000 / its own
      // reach) — computed entirely from this objective's own rows by
      // getResultGroups, never the account's combined spend.
      const isUncountedReach = g.label === "REACH" && g.count === 0;
      let cprValue: string;
      if (isUncountedReach) {
        cprValue = g.avgCpr > 0 ? fmtCurrency2dp(g.avgCpr, currencySymbol) : "—";
      } else if (g.count > 0) {
        cprValue = fmtCurrency2dp(g.avgCpr, currencySymbol);
      } else if (g.totalSpend > 0) {
        // Real spend, zero results — the cost is genuinely undefined
        // (dividing by zero), not "$0.00" and not silently hidden. The
        // client should still see that this objective ran and spent money.
        cprValue = "N/A";
      } else {
        cprValue = "—";
      }

      return {
        label: g.label,
        // The real costLabel from getResultLabels() (e.g. "COST PER LEAD",
        // "COST PER SUBSCRIPTION") — the Combined Total table always shows
        // the actual objective's cost label, never an abbreviation.
        costLabel: g.costLabel,
        value: fmtResultCount(g.count),
        cprValue,
      };
    }),
  };
}

/**
 * The Combined Total ("Campaign Overview") slide's table is 3 rows × (6 +
 * 2 per objective) columns — 6 static columns are always the same; this is
 * the single, explicit source of truth for those and for the grid's overall
 * shape, consumed positionally by the PPTX render layer (see
 * pptx/table-slide.ts) so a column can never silently disappear: the render
 * layer validates the template's actual table against this same shape and
 * throws if they ever drift apart (or grows/shrinks the table to match —
 * see table-slide.ts's file header) instead of quietly dropping whatever
 * doesn't line up.
 *
 * Column order: Month, Ad Spend, Reach, Impressions, CTR (All), CPC (All),
 * then one [label, cost label] pair per entry in headers.resultColumns —
 * however many objectives are running (Fix 1: never capped at 2, so a
 * Link Clicks + Meta Form Leads + Reach account gets 3 pairs, not 2 with the
 * third dropped). This is a direct positional mapping of TableRowData's own
 * field order, so adding/reordering a TableRowData field must be a
 * deliberate, visible change here too, not something that happens to line
 * up implicitly.
 */
export const COMBINED_TOTAL_STATIC_HEADERS = [
  "Month",
  "Ad Spend",
  "Reach",
  "Impressions",
  "CTR (All)",
  "CPC (All)",
] as const;

/** Keep the objective count next to CPM. Mixed objectives can have a
 * narrower denominator than the account total, even if values happen to tie. */
export function redundantImpressionColumns(header: string[], visibleRows: string[][]): number[] {
  return header.length === 8 && /^impressions$/i.test(header[3]) &&
    /^impressions$/i.test(header[6]) && visibleRows.length > 0 &&
    visibleRows.every(row => row[3] === row[6]) ? [3] : [];
}

/** At 4+ distinct objectives the horizontal table shrinks past readability — use stacked rows instead. */
export const COMBINED_TOTAL_STACKED_OBJECTIVE_THRESHOLD = 4;

export interface CombinedTotalTableOptions {
  showMtdRow?: boolean;
  showPeriodRow?: boolean;
}

export function shouldUseStackedCombinedTotalLayout(objectiveCount: number): boolean {
  return objectiveCount >= COMBINED_TOTAL_STACKED_OBJECTIVE_THRESHOLD;
}

function staticCombinedTotalRow(row: TableRowData): string[] {
  return [row.monthLabel, row.spend, row.reach, row.impressions, row.ctr, row.cpc];
}

/** Vertical objective rows under the static metrics — used when 4+ objectives would crowd one header row. */
export function buildCombinedTotalStackedTableGrid(
  periodRow: TableRowData,
  mtdRow: TableRowData,
  headers: TableHeaderLabels,
  options: CombinedTotalTableOptions = {},
): string[][] {
  const showMtdRow = options.showMtdRow !== false;
  const showPeriodRow = options.showPeriodRow !== false;
  const dualPeriod = showMtdRow && showPeriodRow;

  const grid: string[][] = [[...COMBINED_TOTAL_STATIC_HEADERS]];
  if (showMtdRow) grid.push(staticCombinedTotalRow(mtdRow));
  if (showPeriodRow) grid.push(staticCombinedTotalRow(periodRow));

  if (dualPeriod) {
    grid.push(["Objective", "MTD Results", "MTD Cost", "Period Results", "Period Cost", ""]);
  } else {
    grid.push(["Objective", "Results", "Cost per result", "", "", ""]);
  }

  const mtdByLabel = new Map(mtdRow.resultColumns.map((c) => [c.label, c]));
  const periodByLabel = new Map(periodRow.resultColumns.map((c) => [c.label, c]));

  for (const { label } of headers.resultColumns) {
    const mtdCol = mtdByLabel.get(label);
    const periodCol = periodByLabel.get(label);
    if (dualPeriod) {
      grid.push([
        label,
        mtdCol?.value ?? "—",
        mtdCol?.cprValue ?? "—",
        periodCol?.value ?? "—",
        periodCol?.cprValue ?? "—",
        "",
      ]);
    } else {
      const col = showMtdRow ? mtdCol : periodCol;
      grid.push([label, col?.value ?? "—", col?.cprValue ?? "—", "", "", ""]);
    }
  }

  return grid;
}

export function buildCombinedTotalTableGrid(
  periodRow: TableRowData,
  mtdRow: TableRowData,
  headers: TableHeaderLabels,
  options: CombinedTotalTableOptions = {},
): string[][] {
  if (shouldUseStackedCombinedTotalLayout(headers.resultColumns.length)) {
    return buildCombinedTotalStackedTableGrid(periodRow, mtdRow, headers, options);
  }

  const headerRow = [
    ...COMBINED_TOTAL_STATIC_HEADERS,
    ...headers.resultColumns.flatMap((c) => [c.label, c.costLabel]),
  ];
  const dataRow = (row: TableRowData): string[] => {
    // Looked up by objective LABEL, not position: a row's own resultColumns
    // can be a different subset/order than the shared header (e.g. the
    // Period row ran a different objective mix than MTD) — "—" for any
    // header column this particular row has no data for, same as the old
    // fixed 2-column version did for an unused second objective.
    const byLabel = new Map(row.resultColumns.map((c) => [c.label, c]));
    const resultCells = headers.resultColumns.flatMap(({ label }) => {
      const col = byLabel.get(label);
      return col ? [col.value, col.cprValue] : ["—", "—"];
    });
    return [row.monthLabel, row.spend, row.reach, row.impressions, row.ctr, row.cpc, ...resultCells];
  };
  return [headerRow, dataRow(mtdRow), dataRow(periodRow)];
}

/** Account-level Combined Total row from already-aggregated campaign/ad-set rows. */
export function buildAggregatedTableRow(
  rows: MetricRow[],
  currencySymbol: string,
  objectiveMap: Map<string, ResultLabels>,
  timezone = "UTC",
): TableRowData {
  return computeTableRow(rows, currencySymbol, false, objectiveMap, new Date(), undefined, timezone);
}

/** Multi-Month Historical final slide — one data row per calendar month (oldest first). */
export function buildHistoricalComparisonTableGrid(rows: TableRowData[], headers: TableHeaderLabels): string[][] {
  const headerRow = [
    ...COMBINED_TOTAL_STATIC_HEADERS,
    ...headers.resultColumns.flatMap((c) => [c.label, c.costLabel]),
  ];
  const dataRow = (row: TableRowData): string[] => {
    const byLabel = new Map(row.resultColumns.map((c) => [c.label, c]));
    const resultCells = headers.resultColumns.flatMap(({ label }) => {
      const col = byLabel.get(label);
      return col ? [col.value, col.cprValue] : ["—", "—"];
    });
    return [row.monthLabel, row.spend, row.reach, row.impressions, row.ctr, row.cpc, ...resultCells];
  };
  return [headerRow, ...rows.filter((r) => r.hasData).map(dataRow)];
}

/** Client-facing copy when the selected reporting window has no delivery. */
export function buildPausedAccountMessage(accountName: string, reportType: ReportType = "WEEKLY"): string {
  const windowLabel =
    reportType === "MONTHLY"
      ? "in the selected month"
      : reportType === "QUARTER"
        ? "this quarter"
        : reportType === "YTD"
          ? "year to date"
          : reportType === "DAILY"
            ? "on the selected day"
            : "in the selected reporting period";
  return (
    `No impressions, spend or results were recorded for ${accountName} ${windowLabel}.`
  );
}

function buildLast30DaysChartSlide(params: {
  filteredMtdDailyRows: NreRow[];
  dateBoundsRows?: NreRow[];
  monthlyLabelRange?: DateRangeIso;
  chartRange: DateRangeIso;
  now: Date;
  timezone: string;
  campaignObjectiveMap: Map<string, CampaignObjectiveRef>;
  hasDeliveryStatusData: boolean;
  currencySymbol: string;
  reportType: ReportType;
  mtdRow: TableRowData;
  slideCampaignNames?: string[];
  resultCountingMode?: ResultCountingMode;
  /** Wizard-confirmed objectives — chart-window detection must not override these. */
  pinnedCampaignObjectiveKeys?: Set<string>;
  metaCampaignPeriodReach?: MetaCampaignPeriodReachMaps;
}): ChartSlideData | null {
  const resultCountingMode = params.resultCountingMode ?? "standard";
  const chartRange = capRangeToData(
    params.chartRange,
    params.dateBoundsRows ?? params.filteredMtdDailyRows,
    params.now,
    params.timezone,
  );
  const chartRawRows = filterRawRowsToRange(params.filteredMtdDailyRows, chartRange.startIso, chartRange.endIso);
  const chartRows: AggRow[] = aggregateRows(chartRawRows);
  const chartRawGroups = groupRawRowsByCampaign(chartRawRows);
  const actualChartRangeForReach = computeActualDataRangeInWindow(chartRawRows, chartRange) ?? chartRange;
  const chartReachOpts: ReachAggregationOptions | undefined = params.metaCampaignPeriodReach
    ? {
        metaCampaignPeriodReach: params.metaCampaignPeriodReach,
        periodRange: actualChartRangeForReach,
        scope: "campaign",
      }
    : undefined;
  const chartObjectiveMap = new Map(params.campaignObjectiveMap);
  const pinned = params.pinnedCampaignObjectiveKeys ?? new Set<string>();
  buildCampaignObjectiveMap(chartRawRows).forEach((labels, name) => {
    if (!pinned.has(name)) chartObjectiveMap.set(name, labels);
    else if (!chartObjectiveMap.has(name)) chartObjectiveMap.set(name, labels);
  });
  const chartGroups: Record<string, AggRow[]> = {};
  chartRows.forEach((row) => {
    const name = String(row.campaign_name || "").trim();
    if (!chartGroups[name]) chartGroups[name] = [];
    chartGroups[name].push(row);
  });
  const chartCampaignNames = Array.from(
    new Set([...Object.keys(chartGroups), ...(params.slideCampaignNames ?? [])]),
  ).sort();

  let totalAllSpend = 0;
  const chartCampaignsAll: ChartCampaignData[] = chartCampaignNames.map((name) => {
    const rows = chartGroups[name] || [];
    const rawRowsForObjective = chartRawGroups[name] || [];
    const spend = rows.reduce((s, r) => s + parseCellNum(r.spend), 0);
    const chartRaw = rawRowsForObjective.length > 0 ? rawRowsForObjective : rows;
    const { ctr: avgCtr } = combinedCtrCpcFromRows(chartRaw);
    const chartObjective = chartObjectiveMap.get(normalizeCampaignName(name)) ?? {
      resultLabel: "RESULTS",
      costLabel: "COST PER RESULT",
    };
    const resLabel = chartObjective.resultLabel;
    const cprLabel = chartObjective.costLabel;
    const objectiveCountRows = rawRowsForObjective.length > 0 ? rawRowsForObjective : rows;
    let { count: results, cpr } = comparisonObjectiveTotals(objectiveCountRows, chartObjective, resultCountingMode, {
      ...chartReachOpts,
      scope: "campaign",
    });
    if (resLabel === "REACH" && objectiveCountRows.length > 0) {
      const periodReach = aggregateReach(objectiveCountRows, chartReachOpts);
      if (periodReach > 0) {
        results = periodReach;
        cpr = spend > 0 ? (spend * 1000) / periodReach : 0;
      }
    }
    totalAllSpend += spend;

    const isActive =
      rows.some((r) => isActiveDeliveryStatus(r.delivery_status)) ||
      (spend > 0 && !rows.some((r) => deliveryStatusIndicator(r.delivery_status) !== null));
    const statusIndicator = params.hasDeliveryStatusData
      ? campaignStatusIndicator(rows.map((r) => r.delivery_status))
      : null;

    return { name, spend, results, cpr, avgCtr, resLabel, cprLabel, isActive, statusIndicator };
  });
  // Drop selected campaigns with no spend and no results in this window —
  // avoids "0 results" bars for campaigns that did not run in the last 30 days.
  const chartCampaigns = chartCampaignsAll.filter((c) => c.spend > 0 || c.results > 0);
  totalAllSpend = chartCampaigns.reduce((s, c) => s + c.spend, 0);

  if (chartCampaigns.length === 0 || totalAllSpend <= 0) return null;

  const actualChartRange = params.monthlyLabelRange ?? actualChartRangeForReach;
  const chartRangeLabel = getDateRangeAbbrLabel(actualChartRange.startIso, actualChartRange.endIso);
  const chartRangeYear = parseDate(actualChartRange.endIso)?.year;
  const periodSubLabel =
    chartRangeLabel && chartRangeYear ? `${chartRangeLabel}, ${chartRangeYear}` : chartRangeLabel;
  const startParsed = parseDate(actualChartRange.startIso);
  const endParsed = parseDate(actualChartRange.endIso);
  const actualPeriodDays =
    startParsed && endParsed
      ? Math.round(
          (Date.UTC(endParsed.year, endParsed.month - 1, endParsed.day) -
            Date.UTC(startParsed.year, startParsed.month - 1, startParsed.day)) /
            86400000,
        ) + 1
      : undefined;
  const campaignSpendByObjective = new Map<string, number>();
  chartCampaigns.forEach((c) => {
    campaignSpendByObjective.set(c.resLabel, (campaignSpendByObjective.get(c.resLabel) ?? 0) + c.spend);
  });
  const chartObjectiveGroups = groupResultsByCampaignObjective(
    chartRawRows as MetricRow[],
    chartObjectiveMap,
    undefined,
    resultCountingMode,
    chartReachOpts,
  );
  const chartSnapshotRow = computeTableRow(
    chartRawRows as MetricRow[],
    params.currencySymbol,
    false,
    chartObjectiveMap,
    params.now,
    actualChartRangeForReach,
    params.timezone,
    resultCountingMode,
    params.metaCampaignPeriodReach,
  );
  const activeCampaignCount = chartCampaigns.filter((d) => d.isActive).length;

  return {
    periodLabel: "Last30",
    campaigns: chartCampaigns,
    totalAllSpend,
    activeCampaignCount,
    snapshot: buildChartSnapshotKpis({
      mtdResultColumns: chartSnapshotRow.resultColumns,
      mtdGroups: chartObjectiveGroups,
      totalAllSpendFormatted: fmtCurrency(totalAllSpend, params.currencySymbol),
      activeCampaignCount,
      currencySymbol: params.currencySymbol,
      campaignSpendByObjective,
    }),
    reportType: params.reportType,
    mtdMonthName: getMonthName(chartRange.endIso) ?? params.mtdRow.monthName,
    periodSubLabel,
    actualPeriodDays,
  };
}

// ─────────────────────────── Main entry point ──────────────────────────────

export function buildReportData(input: BuildReportDataInput): ReportData {
  const {
    accountName,
    currencySymbol,
    timezone,
    monthlyBudget,
    showBudgetPacingOnCover = false,
    mtdDailyRows,
    periodRows,
    selectedCampaigns,
    selectedAdSets,
    weeklyRange,
    reportType = "WEEKLY",
    now = new Date(),
    selectedMetrics,
    campaignObjectives,
    objectiveCache,
    campaignMetricOverrides,
    adNameColumn: adNameColumnInput,
    creativeOnly = false,
    platform: platformInput,
    alignResultsWithCsvExport = true,
    metaCampaignPeriodReach,
  } = input;
  const platform = platformInput ?? "META";
  const resultCountingMode: ResultCountingMode = alignResultsWithCsvExport ? "meta-csv-export" : "standard";
  const isMonthlyReport = reportType === "MONTHLY";
  const isQuarterReport = reportType === "QUARTER";
  const isYtdReport = reportType === "YTD";
  const isCalendarSpanReport = isMonthlyReport || isQuarterReport || isYtdReport;
  const isDailyReport = reportType === "DAILY";
  const isCreativeReport = reportType === "CREATIVE" || creativeOnly;

  const campaignFilteredRows = filterRowsByCampaigns(mtdDailyRows, selectedCampaigns ?? null);
  // selectedAdSets is NOT applied here — see its doc comment on
  // BuildReportDataInput: it only prunes which ad-set slides get built
  // (Phase A2 below), never the rows that feed MTD/weekly totals.
  const filteredMtdDailyRows = campaignFilteredRows;
  const mtdCalendarRange =
    isQuarterReport
      ? computeQuarterRangeIso(now, timezone)
      : isYtdReport
        ? computeYtdRangeIso(now, timezone)
        : computeMtdRangeIso(filteredMtdDailyRows, now, timezone);
  const resolvedWeeklyRange =
    weeklyRange ?? (!isCalendarSpanReport ? computeWeeklyRangeOptions(filteredMtdDailyRows, now, timezone).last7 : undefined);
  // When the CSV ends before calendar yesterday, capRangeToData shifts the labeled
  // week back (e.g. Oct 11–17). Aggregation must use that same window — not the
  // uncapped calendar last7 (Oct 12–18), or deck totals drop the first day.
  // Date bounds use the full upload; campaign selection filters financial observations only.
  const effectiveWeeklyRange =
    resolvedWeeklyRange && !isCalendarSpanReport
      ? capRangeToData(resolvedWeeklyRange, mtdDailyRows, now, timezone)
      : resolvedWeeklyRange;
  const split = splitMtdDaily(filteredMtdDailyRows, now, {
    ...(effectiveWeeklyRange ? { weeklyRange: effectiveWeeklyRange } : {}),
    timezone,
  });

  const filteredPeriodRows = periodRows ?? [];
  const weeklyRows: AggRow[] = split?.weeklyRows ?? [];
  let mtdRows: AggRow[] = split?.mtdRows ?? [];
  let primaryRows: AggRow[];
  let primaryRawRows: NreRow[];

  if (isQuarterReport || isYtdReport) {
    primaryRawRows = filterNreRowsByDateRange(filteredMtdDailyRows, mtdCalendarRange);
    primaryRows = aggregateRows(primaryRawRows);
    mtdRows = primaryRows;
  } else if (isMonthlyReport) {
    primaryRows = mtdRows;
    primaryRawRows = split?.mtdRawRows ?? [];
  } else {
    primaryRows = weeklyRows;
    primaryRawRows = split?.weeklyRawRows ?? [];
  }

  // Meta exports can include explicit zero-spend rows for paused campaigns.
  const isPaused = !primaryRows.some(row => row.spend > 0);

  const adNameColumn =
    adNameColumnInput ??
    detectAdNameColumn(primaryRawRows.length > 0 ? Object.keys(primaryRawRows[0]._raw || {}) : []);

  function keptCampaignNamesForCreative(
    rawRows: NreRow[],
    selected: string[] | null | undefined,
  ): Set<string> {
    const names = new Set<string>();
    rawRows.forEach((row) => {
      const c = String(row.campaign_name || "").trim();
      if (c) names.add(c);
    });
    if (selected && selected.length > 0) {
      return new Set(selected.filter((c) => names.has(c)));
    }
    return names;
  }

  function buildCreativeSections(dateLine: string, rawForCreative: NreRow[]): CreativeReportSections | null {
    if (!adNameColumn || rawForCreative.length === 0) return null;
    return buildCreativeReportSections({
      rawRows: rawForCreative,
      adNameColumn,
      currencySymbol,
      dateRangeLine: dateLine,
      keptCampaignNames: keptCampaignNamesForCreative(rawForCreative, selectedCampaigns),
    });
  }

  if (isCreativeReport) {
    const creativeRange = computeCreativeRangeIso(filteredMtdDailyRows, now, 30);
    const creativeRaw = creativeRange
      ? filterRawRowsToRange(
          filterRowsByCampaigns(filteredMtdDailyRows, selectedCampaigns ?? null),
          creativeRange.startIso,
          creativeRange.endIso,
        )
      : [];
    const dateLine = creativeRange
      ? getDateRangeShortLabel(creativeRange.startIso, creativeRange.endIso)
      : "";
    const creative = buildCreativeSections(dateLine, creativeRaw);
    const creativeAgg = aggregateRows(creativeRaw);
    const creativeMtdSpendTotal = creativeAgg.reduce((sum, row) => sum + (row.spend || 0), 0);
    const { score, badge } = calculateAccountHealth(creativeAgg, "Weekly");
    const coverDate = formatCoverReportDate(filteredMtdDailyRows, now, timezone);
    const emptyRow = computeTableRow([], currencySymbol, false, new Map(), now, undefined, timezone);
    return {
      isPaused: !creative || creative.overviewSlides.length === 0,
      platform,
      reportType: "CREATIVE",
      cover: {
        accountName,
        reportDate: coverDate,
        dateRange: dateLine,
        healthBadge: badge,
        healthScore: score,
        budgetSummary: buildBudgetSummary(
          creativeMtdSpendTotal,
          monthlyBudget,
          currencySymbol,
          { showOnCover: showBudgetPacingOnCover, timezone },
        ),
      },
      campaignSlides: [],
      adSetSlides: [],
      creative,
      creativeOnly: true,
      pausedMessage:
        !creative || creative.overviewSlides.length === 0
          ? "No ad-level data found. Upload an Ad-level CSV with an Ad Name column."
          : null,
      chart: null,
      periodRow: emptyRow,
      mtdRow: emptyRow,
      tableHeaderLabels: { resultColumns: [] },
      fileDateRange: dateLine,
      objectiveWarnings: [],
      mtdSpendTotal: creativeMtdSpendTotal,
    };
  }

  // Step 0 — single source of truth for campaign objective detection (see
  // objective.ts's buildCampaignObjectiveMap doc comment): permanent fix for
  // campaign slides and the Combined Total table disagreeing on a campaign's
  // objective when each independently re-detected it from a row set that
  // only partially overlapped the other's. Built once here, before any
  // slide or table row is built, and reused by every consumer below —
  // computeTableRow's MTD row, every campaign/ad-set summary slide (Phase
  // A1/A2), and the Combined Total table's column grouping. Built from
  // original MTD + primary observations; rollups retain these rows too, so
  // no secondary column can erase the source event before classification.
  const objectiveSourceRows = [...new Set([...(split?.mtdRawRows ?? []), ...primaryRawRows])];
  const campaignObjectiveMap = buildCampaignObjectiveMap(objectiveSourceRows);
  // Objective Confirmation wizard step — a user-reviewed/corrected
  // objective always wins over the engine's own detection, for every
  // consumer that reads campaignObjectiveMap below (campaign slides,
  // ad-set slides via their parent campaign, and the Combined Total
  // table's column grouping all already read from this one map — see the
  // doc comment above). Scoped to THIS month's campaigns only: a campaign
  // absent from campaignObjectives simply keeps its engine-detected
  // objective. See previousMonthObjectiveMap below for how — and how much —
  // this now also reaches a continuing campaign's Previous Month row.
  if (campaignObjectives) {
    for (const [name, objective] of Object.entries(campaignObjectives)) {
      campaignObjectiveMap.set(normalizeCampaignName(name), objective);
    }
  }
  const pinnedCampaignObjectiveKeys = new Set(
    Object.keys(campaignObjectives ?? {}).map((name) => normalizeCampaignName(name)),
  );
  // Step 4's Per Campaign Customisation — see BuildReportDataInput's
  // campaignMetricOverrides doc comment for the hard-replacement semantics.
  // Normalized the same way as campaignObjectiveMap above so lookups inside
  // computeMetaSlideMetrics use the same key convention as every other
  // campaign-name map in this function.
  const campaignMetricOverrideMap = new Map<string, string[]>(
    Object.entries(campaignMetricOverrides ?? {}).map(([name, keys]) => [normalizeCampaignName(name), keys]),
  );
  // A campaign's Previous Month objective is independently resolved from
  // that separate upload's own (different month's) raw rows — unaggregated,
  // same as always; Previous Month Data is one row per campaign/ad-set for
  // the WHOLE month (a real date_start-to-date_end range per row), not
  // per-day like the MTD Daily CSV, so it deliberately never goes through
  // aggregateRows (which assumes one-row-per-day and would collapse that
  // range down to a single day — see getRowDate/aggregate.ts).
  const previousMonthObjectiveMap = buildCampaignObjectiveMap(filteredPeriodRows as MetricRow[]);
  // Part 6 bug fix — a campaign that continued from last month into this
  // one already has a user-reviewed/confirmed objective sitting in
  // campaignObjectiveMap (engine-detected, and wizard-corrected if the user
  // touched the Objective Confirmation step); that confirmation is the
  // single most reliable signal available for this SAME campaign's Previous
  // Month row too, so it wins over independently re-detecting the objective
  // from last month's own (often blanker/staler) result_type data.
  //
  // Objective Confirmation memory cache (Part 4) — a campaign present ONLY
  // in Previous Month Data (paused/renamed since, so campaignObjectiveMap
  // has no entry for it at all) still checks the client's PERSISTED cache
  // next, before falling back to its own independently-resolved objective —
  // a past confirmation from an earlier report is a far more reliable
  // signal than re-detecting from last month's own (often blanker/staler)
  // raw rows. Only reached when there's no current-month entry to prefer.
  for (const name of previousMonthObjectiveMap.keys()) {
    const confirmed = campaignObjectiveMap.get(name);
    if (confirmed) {
      previousMonthObjectiveMap.set(name, confirmed);
      continue;
    }
    const cached = objectiveCache?.[name];
    if (cached) previousMonthObjectiveMap.set(name, cached);
  }

  // Whether the CSV actually has delivery-status data anywhere at all — a
  // file without that column (the common case) falls back to the original
  // spend-based "active" heuristic instead of every campaign coming back as
  // inactive just because the status column doesn't exist.
  const hasDeliveryStatusData = filteredMtdDailyRows.some((r) => (r.delivery_status || "").trim() !== "");

  // Global reporting date range — the intended weekly or MTD window, not the
  // min/max dates of whichever campaigns happened to deliver during it.
  let globalWeekDateRange = "";
  let displayWeeklyRange: DateRangeIso | undefined;
  const displayCalendarRange = isCalendarSpanReport
    ? capCalendarRangeEndToData(mtdCalendarRange, mtdDailyRows, now, timezone)
    : undefined;
  if (isCalendarSpanReport && displayCalendarRange) {
    globalWeekDateRange = getDateRangeShortLabel(displayCalendarRange.startIso, displayCalendarRange.endIso);
  } else if (effectiveWeeklyRange) {
    displayWeeklyRange = effectiveWeeklyRange;
    globalWeekDateRange = getDateRangeShortLabel(displayWeeklyRange.startIso, displayWeeklyRange.endIso);
  } else {
    let globalWeekStart = "";
    let globalWeekEnd = "";
    primaryRows.forEach((r) => {
      if (r.date_start && (!globalWeekStart || r.date_start < globalWeekStart)) globalWeekStart = r.date_start;
      if (r.date_end && (!globalWeekEnd || r.date_end > globalWeekEnd)) globalWeekEnd = r.date_end;
    });
    globalWeekDateRange = globalWeekStart && globalWeekEnd ? getDateRangeShortLabel(globalWeekStart, globalWeekEnd) : "";
  }

  const fileRangeStart =
    displayWeeklyRange?.startIso ?? displayCalendarRange?.startIso ?? resolvedWeeklyRange?.startIso ?? mtdCalendarRange.startIso;
  const fileRangeEnd =
    displayWeeklyRange?.endIso ?? displayCalendarRange?.endIso ?? resolvedWeeklyRange?.endIso ?? mtdCalendarRange.endIso;
  const fileStartDate = globalWeekDateRange ? formatDateUS(fileRangeStart) : "unknown";
  const fileEndDate = globalWeekDateRange ? formatDateUS(fileRangeEnd) : "unknown";
  const fileDateRange =
    fileStartDate !== "unknown" && fileEndDate !== "unknown"
      ? fileStartDate + " to " + fileEndDate
      : "Date range unavailable";

  const reportDateStr = formatCoverReportDate(mtdDailyRows, now, timezone);

  // A campaign can start late or finish early inside a fully queried month.
  // Label both slides from source coverage before campaign filtering. Partial
  // exports retain their observed dates. This never expands the metric window.
  const bounds = isMonthlyReport ? computeCsvDateBounds(mtdDailyRows) : null;
  const monthlyLabelRange =
    displayCalendarRange &&
    bounds &&
    bounds.minIso <= displayCalendarRange.startIso &&
    bounds.maxIso >= displayCalendarRange.endIso
      ? displayCalendarRange
      : undefined;

  const chartRange = resolveStandardChartRange({
    reportType,
    rows: mtdDailyRows,
    now,
    timezone,
    primaryRange: displayWeeklyRange ?? resolvedWeeklyRange ?? null,
    calendarRange: mtdCalendarRange,
  });

  const mtdSpendTotal = mtdRows.reduce((sum, row) => sum + (row.spend || 0), 0);
  const budgetSummaryLine = buildBudgetSummary(mtdSpendTotal, monthlyBudget, currencySymbol, {
    showOnCover: showBudgetPacingOnCover,
    timezone,
    reportMonthIso: mtdCalendarRange.startIso.slice(0, 7),
  });

  // ── Cover ──────────────────────────────────────────────────────────────
  let cover: CoverData;
  if (isPaused) {
    cover = {
      accountName,
      reportDate: reportDateStr,
      dateRange: globalWeekDateRange || fileDateRange,
      healthBadge: "⚙️ Campaigns Paused",
      healthScore: 0,
      budgetSummary: "",
    };
  } else {
    const periodLabel = isMonthlyReport
      ? "Monthly"
      : isQuarterReport
        ? "Quarterly"
        : isYtdReport
          ? "Year-to-date"
          : isDailyReport
            ? "Daily"
            : "Weekly";
    const { score, badge } = calculateAccountHealth(primaryRows, periodLabel);
    cover = {
      accountName,
      reportDate: reportDateStr,
      dateRange: globalWeekDateRange,
      healthBadge: badge,
      healthScore: score,
      budgetSummary: budgetSummaryLine,
    };
  }

  // ── Period row (row 2) + MTD row (row 3) of the 10-column table ─────────
  // Computed regardless of isPaused: fillPeriodSlide_/fillMTDRow_ in the
  // source run unconditionally after the phase-A slide-building block, so a
  // paused CURRENT month can still show real PREVIOUS month data if a Period
  // CSV was uploaded (mtdRow will naturally come back empty since mtdRows is
  // [] when paused).
  let periodRow = computeTableRow(
    filteredPeriodRows as MetricRow[],
    currencySymbol,
    false,
    previousMonthObjectiveMap,
    now,
    undefined,
    timezone,
    resultCountingMode,
    metaCampaignPeriodReach,
  );
  // Combined Total "current period" row — same window as campaign slides for
  // DAILY (yesterday only); full MTD for WEEKLY; calendar span for MONTHLY+.
  const combinedTotalCurrentRange = isDailyReport
    ? (displayWeeklyRange ?? resolvedWeeklyRange ?? mtdCalendarRange)
    : mtdCalendarRange;
  const combinedTotalRawInRange = filterNreRowsByDateRange(filteredMtdDailyRows, combinedTotalCurrentRange);
  const combinedTotalCurrentRows: MetricRow[] = isDailyReport
    ? primaryRawRows.length > 0
      ? primaryRawRows
      : primaryRows
    : combinedTotalRawInRange;
  let mtdRow = computeTableRow(
    combinedTotalCurrentRows,
    currencySymbol,
    true,
    campaignObjectiveMap,
    now,
    combinedTotalCurrentRange,
    timezone,
    resultCountingMode,
    metaCampaignPeriodReach,
  );
  const actualCombinedTotalLabelRange = monthlyLabelRange ?? computeActualDataRangeInWindow(
    combinedTotalRawInRange,
    combinedTotalCurrentRange,
  );
  if (actualCombinedTotalLabelRange && mtdRow.hasData) {
    const calMonthName = getMonthName(combinedTotalCurrentRange.startIso);
    mtdRow = {
      ...mtdRow,
      monthLabel: compactSameMonthRangeLabel(
        actualCombinedTotalLabelRange.startIso,
        actualCombinedTotalLabelRange.endIso,
        calMonthName,
      ),
      fullMonthLabel: getDateRangeAbbrLabel(
        actualCombinedTotalLabelRange.startIso,
        actualCombinedTotalLabelRange.endIso,
      ),
    };
  }

  // An explicit full-month API query with no matching observations confirms zero
  // delivery. Keep its optional row without inventing daily source observations.
  const apiCoverage = apiQueryCoverage(mtdDailyRows);
  const priorMonth = previousCompleteMonth(now, timezone);
  if (reportType === "WEEKLY" && periodRows !== undefined &&
      apiCoverage && apiCoverage.startIso <= priorMonth.startIso && apiCoverage.endIso >= priorMonth.endIso) {
    periodRow = {
      ...periodRow, hasData: true,
      monthLabel: compactSameMonthRangeLabel(priorMonth.startIso, priorMonth.endIso, getMonthName(priorMonth.startIso)),
      fullMonthLabel: getDateRangeAbbrLabel(priorMonth.startIso, priorMonth.endIso),
      monthName: getMonthName(priorMonth.startIso),
      ...(filteredPeriodRows.length === 0 ? {
        spend: fmtCurrency2dp(0, currencySymbol), reach: "0", impressions: "0",
        resultColumns: mtdRow.resultColumns.map(column => ({ ...column, value: "0", cprValue: "—" })),
      } : {}),
    };
  }

  // sameMonthAsCurrentMTD: both rows have real data AND land in the same
  // calendar month (e.g. a report generated on the 1st, before the new
  // month's MTD Daily CSV has any real data of its own yet) — a pure data
  // fact, computed here since only this function has both rows in scope to
  // compare. What to DO about it (hide the MTD row entirely, rather than
  // show two near-identical rows) is a rendering decision left to
  // fill-tags.ts's buildTableSlideXml, including whether reportType
  // matters there — not decided here.
  //
  // The explicit `!== null` guard matters: hasData false leaves monthName
  // null on BOTH rows in the no-data case, and null === null would
  // otherwise wrongly read as "same month".
  const sameMonth =
    periodRow.hasData && mtdRow.hasData && periodRow.monthName !== null && periodRow.monthName === mtdRow.monthName;
  periodRow = { ...periodRow, sameMonthAsCurrentMTD: sameMonth };

  // Table header labels: fillMTDRow_ always runs after fillPeriodSlide_ in the
  // source and both write the same header cells, so MTD's own objectives win
  // whenever MTD has data; only fall back to the period row's when MTD is
  // empty. When BOTH rows have real data, though, their objective mixes can
  // genuinely differ (e.g. Period ran an objective MTD no longer does) — Fix
  // 1 unions both rows' labels rather than picking one exclusively, so an
  // objective present in either row always gets a column, never dropped.
  const headerSource = mtdRow.hasData ? mtdRow : periodRow;
  const otherSource = headerSource === mtdRow ? periodRow : mtdRow;
  const seenLabels = new Set<string>();
  const unionColumnHeaders: { label: string; costLabel: string }[] = [];
  for (const row of otherSource.hasData ? [headerSource, otherSource] : [headerSource]) {
    for (const col of row.resultColumns) {
      if (seenLabels.has(col.label)) continue;
      seenLabels.add(col.label);
      unionColumnHeaders.push({ label: col.label, costLabel: col.costLabel });
    }
  }
  const tableHeaderLabels: TableHeaderLabels = { resultColumns: unionColumnHeaders };
  const combinedTotalStory = undefined;
  const calculationContext: ReportCalculationContext = {
    engineVersion: REPORT_ENGINE_VERSION, asOf: now.toISOString(), timezone,
    primaryRange: isCalendarSpanReport ? mtdCalendarRange : effectiveWeeklyRange,
    combinedRange: combinedTotalCurrentRange,
    campaignObjectives: Object.fromEntries(campaignObjectiveMap),
    periodObjectives: Object.fromEntries(previousMonthObjectiveMap),
  };

  // ── Paused case: message slide instead of campaign/ad-set slides ────────
  // The last-30-days visual chart still renders when that window has spend,
  // even if the selected weekly period is empty (campaigns paused this week).
  if (isPaused) {
    const pausedMessage = buildPausedAccountMessage(accountName, reportType);

    const chart = buildLast30DaysChartSlide({
      filteredMtdDailyRows,
      dateBoundsRows: mtdDailyRows,
      monthlyLabelRange,
      chartRange,
      now,
      timezone,
      campaignObjectiveMap,
      hasDeliveryStatusData,
      currencySymbol,
      reportType,
      mtdRow,
      slideCampaignNames: selectedCampaigns ?? [],
      resultCountingMode,
      pinnedCampaignObjectiveKeys,
      metaCampaignPeriodReach,
    });

    return {
      isPaused: true,
      platform,
      reportType,
      cover,
      campaignSlides: [],
      adSetSlides: [],
      pausedMessage,
      chart,
      periodRow,
      mtdRow,
      tableHeaderLabels,
      combinedTotalStory,
      calculationContext,
      fileDateRange,
      objectiveWarnings: [],
      mtdSpendTotal,
    };
  }

  // ── Campaign grouping ─────────────────────────────────────────────────
  // Keep source grouping stable; presentation order is applied by spend.
  const sortedWeeklyRows = [...primaryRows].sort((a, b) =>
    String(a.campaign_name || "").localeCompare(String(b.campaign_name || "")),
  );

  const campaignGroups: Record<string, AggRow[]> = {};
  sortedWeeklyRows.forEach((row) => {
    const name = String(row.campaign_name || "Unknown Campaign").trim();
    if (!campaignGroups[name]) campaignGroups[name] = [];
    campaignGroups[name].push(row);
  });

  // Raw-row counterparts of campaignGroups (by campaign) and a second
  // grouping by campaign+ad-set — feeds slot-assignment.ts's buildMetaSlots
  // for the extra per-objective dictionary lookups (link clicks, landing
  // page views, etc.) that go beyond the core spend/reach/impressions/ctr/
  // results/cost-per-result fields already computed above.
  const campaignRawGroups: Record<string, NreRow[]> = {};
  const adSetRawGroups: Record<string, NreRow[]> = {};
  primaryRawRows.forEach((row) => {
    const name = String(row.campaign_name || "Unknown Campaign").trim();
    (campaignRawGroups[name] ??= []).push(row);
    const key = adSetKey(name, String(row.ad_set_name || "").trim());
    (adSetRawGroups[key] ??= []).push(row);
  });

  // Part 3/4/8 — the wizard's selectedMetrics (if any) is a single
  // account-wide list (for a mixed-objective account, built by
  // buildMultiObjectiveSelection, it's every detected objective's own
  // result/cost pair combined); it is NOT applied as-is to every campaign's
  // slide — each campaign/ad-set only shows its OWN objective's pair (plus
  // the always-relevant base/secondary metrics), via
  // filterMetricsForCampaignObjective below, computed fresh per call since
  // each campaign has its own objective. `availableMetricsPool` (for Part
  // 4's under-4-on-slide-2 padding) is derived from the CSV's own column
  // headers — every row in one upload shares the same columns, so the first
  // row's `_raw` keys stand in for the full header set without needing a
  // separate headers input threaded all the way in.
  const platformAdapter = createPlatformReportAdapter(platform);
  const metricsPlatform = metricsDictionaryPlatform(platform);
  const slotPlatform = slotAssignmentPlatform(platform);
  const googleContext = platformAdapter.resolveGoogleContext(primaryRawRows, campaignRawGroups);

  const availableMetricsPool: AvailableMetric[] | null =
    selectedMetrics && selectedMetrics.length > 0
      ? listAvailableMetrics(Object.keys(primaryRawRows[0]?._raw ?? {}), metricsPlatform)
      : null;

  /**
   * One slide's worth of metric cards — the automatic per-objective 8-slot
   * assignment (no wizard input), or the wizard's own selectedMetrics,
   * filtered down to THIS campaign/ad-set's own objective (Part 8) and split
   * into slide(s). `baseline` is reused as-is for the handful of keys
   * report-data.ts already computes (spend/reach/impressions/ctr/results/
   * cost_per_result) — see slot-assignment.ts's buildSlotsFromSelection.
   * `campaignObjective` is this specific slide's own {resultLabel,
   * costLabel} — the ad-set call site passes its PARENT campaign's own
   * objective, matching Step 0's single source of truth (see the ad-set
   * loop's own comment below).
   */
  function computeMetaSlideMetrics(
    baseline: MetaSlotBaseline & { cpc?: string },
    rawRows: NreRow[],
    campaignObjective: CampaignObjectiveRef | null,
    campaignName: string,
    googleCampaignKey?: GoogleObjectiveKey,
  ): { dynamicMetrics: (DynamicMetricValue | null)[]; additionalMetricsSlide?: (DynamicMetricValue | null)[] } {
    if (!selectedMetrics || selectedMetrics.length === 0 || !availableMetricsPool) {
      if (platformAdapter.usesGoogleSlots) {
        return {
          dynamicMetrics: buildGoogleSlots(
            googleCampaignKey ?? googleContext?.fileObjectiveKey ?? "search",
            {
              spend: baseline.spend,
              reach: baseline.reach,
              impressions: baseline.impressions,
              ctr: baseline.ctr,
              cpc: baseline.cpc ?? "—",
              results: baseline.resultValue,
              cpr: baseline.cprValue,
            },
            rawRows,
            currencySymbol,
          ),
        };
      }
      return { dynamicMetrics: buildMetaSlots(baseline, rawRows, currencySymbol) };
    }
    const baselineValues: Partial<Record<string, string>> = platformAdapter.usesGoogleSlots
      ? {
          spend: baseline.spend,
          reach: baseline.reach,
          impressions: baseline.impressions,
          ctr: baseline.ctr,
          avg_cpc: baseline.cpc ?? "—",
          conversions: baseline.resultValue,
          cost_per_conv: baseline.cprValue,
        }
      : {
          spend: baseline.spend,
          reach: baseline.reach,
          impressions: baseline.impressions,
          ctr: baseline.ctr,
          results: baseline.resultValue,
          cost_per_result: baseline.cprValue,
        };
    // Part 8 — a mixed-objective selection's own per-campaign pair uses a
    baselineValues.frequency = parseCellNum(baseline.reach) > 0
      ? `${(parseCellNum(baseline.impressions) / parseCellNum(baseline.reach)).toFixed(2)}x` : "—";
    // SYNTHETIC key (e.g. "website_leads"/"cost_per_website_leads", see
    // objectiveMetricKeys/buildMultiObjectiveSelection), not the generic
    // "results"/"cost_per_result" keys above. Without this, buildSlotsFromSelection's
    // baseline lookup would miss on that synthetic key and fall through to
    // re-aggregating raw CSV rows by column name — which can disagree with
    // baseline.resultValue, since that value is already correctly filtered
    // to rows whose own resolved objective matches this campaign's assigned
    // one (getGroupedResultDisplayForObjective/getSingleRowResultDisplayForObjective),
    // while a fresh raw-column sum is not. REACH's own pair (CPM/COST PER 1K
    // REACHED) is a real dictionary metric with its own per-unit aggregation,
    // not a stand-in for results/cost_per_result, so it's deliberately left
    // to resolve via the normal raw-row lookup instead.
    if (campaignObjective) {
      const { resultKey, costKey, dedicated } = objectiveMetricKeys(campaignObjective.resultLabel);
      if (!dedicated || campaignObjective.resultLabel === "LINK CLICKS" || ["VIDEO VIEWS", "THRUPLAYS", "2-SECOND VIDEO VIEWS"].includes(campaignObjective.resultLabel)) {
        baselineValues[resultKey] = baseline.resultValue;
        baselineValues[costKey] = baseline.cprValue;
      }
      // Bug fix — "cost_per_lead" (meta-dictionary.ts) is a real dedicated
      // CSV column some Meta InstantForms exports use instead of "Cost per
      // on-facebook lead", selected by available-metrics.ts's META FORM
      // LEADS case when the CSV has that exact header. Its own dictionary
      // entry's perUnitOf is "website_leads" (correct for the OTHER
      // objectives — leads/website_leads — this same key is also
      // selectable for), which has no data on a META FORM LEADS campaign's
      // own rows, so aggregateDynamicMetrics' sum(spend)/sum(perUnitOf)
      // always resolves to NaN -> "—" for it here. Cost per result IS cost
      // per lead for this objective (baseline.cprValue is already computed
      // from this campaign's own objective-matched rows, same as costKey
      // above), so alias it the same way — scoped to META FORM LEADS only,
      // never touching a WEBSITE LEADS campaign's own (correct) reading of
      // this key if a user manually adds it there via the Metric Cards
      // "Add from your CSV" pool.
      if (objectiveKeyFor(campaignObjective.resultLabel) === "meta_form_leads") {
        baselineValues["cost_per_lead"] = baseline.cprValue;
        baselineValues["meta_form_leads"] = baseline.resultValue;
        baselineValues["cost_per_meta_form_lead"] = baseline.cprValue;
      }
    }
    if (campaignObjective?.resultLabel === "LANDING PAGE VIEWS") {
      baselineValues.landing_page_views = baseline.resultValue;
      baselineValues.cost_per_lpv = baseline.cprValue;
    }
    if (campaignObjective?.resultLabel.includes("MESSAGING") || campaignObjective?.resultLabel === "CONVERSATIONS") {
      baselineValues.messaging_conversations_started = baseline.resultValue;
      baselineValues.cost_per_conversation = baseline.cprValue;
    }
    if (campaignObjective?.resultLabel === "IMPRESSIONS") baselineValues.cpm = baseline.cprValue;
    if (campaignObjective?.resultLabel === "REACH") baselineValues.cost_per_1k_reached = baseline.cprValue;
    // Step 4 Section B — a user-edited campaign gets its own explicit metric
    // list as a HARD REPLACEMENT of the automatic per-objective narrowing
    // below, not an additional filter on top of it (see
    // BuildReportDataInput.campaignMetricOverrides doc comment). A campaign
    // absent from the map keeps the automatic filterMetricsForCampaignObjective
    // behavior, unchanged from before this override existed.
    const override = campaignMetricOverrideMap.get(normalizeCampaignName(campaignName));
    // Thing 1 (three-layer objective architecture rebuild) — stripNeverKeys
    // is applied AFTER either branch, including the explicit per-campaign
    // override: "no campaign ever shows another objective's primary
    // metrics" holds regardless of what the user selected in Metric
    // Review, so even a deliberate override can never re-introduce a card
    // this campaign's own objective forbids (e.g. a website_leads card on
    // a META FORM LEADS campaign's slide).
    //
    // Override keys are applied IN OVERRIDE ORDER (the chips on screen),
    // not `selectedMetrics.filter` union order. The account-wide union can
    // put cpc_all ahead of link_clicks when another campaign uses CPC (All).
    const relevantMetrics = stripNeverKeys(
      override ? metricsInOverrideOrder(override, selectedMetrics) : filterMetricsForCampaignObjective(selectedMetrics, campaignObjective),
      objectiveKeyFor(campaignObjective?.resultLabel),
    ).filter((m): m is SelectedMetric => m !== null);
    const labelledMetrics = campaignObjective?.resultLabel === "LINK CLICKS"
      ? relevantMetrics.map(metric => metric.key === "cpc_link_click" ? { ...metric, label: "CPLC" } : metric)
      : relevantMetrics;
    const [slide1Keys, ...extraPages] = splitMetricsForSlides(
      labelledMetrics,
      availableMetricsPool,
      campaignObjective?.resultLabel,
      campaignObjective?.costLabel,
    );
    const dynamicMetrics = buildSlotsFromSelection(slide1Keys, baselineValues, rawRows, slotPlatform, currencySymbol);
    // Kept flat in persisted data for existing archives/share-edit compatibility.
    const additionalMetricsSlide = extraPages.length
      ? buildSlotsFromSelection(extraPages.flat(), baselineValues, rawRows, slotPlatform, currencySymbol)
      : undefined;
    return { dynamicMetrics, additionalMetricsSlide };
  }

  // Ad-set MTD spend, keyed by campaign+ad-set — an individual ad set slide
  // is only worth generating if the ad set's TOTAL MTD spend clears the
  // threshold below, not just its spend within the (possibly much smaller)
  // weekly window.
  const mtdAdSetSpend: Record<string, number> = {};
  mtdRows.forEach((row) => {
    const name = String(row.campaign_name || "Unknown Campaign").trim();
    const key = adSetKey(name, String(row.ad_set_name || "").trim());
    mtdAdSetSpend[key] = (mtdAdSetSpend[key] || 0) + parseCellNum(row.spend);
  });

  // Selection controls all report summaries; detail slides independently require
  // positive spend in their own reporting window, even when explicitly selected.
  const campaignSlideSpend = new Map(Object.entries(campaignGroups).map(([name, rows]) =>
    [name, rows.reduce((sum, row) => sum + parseCellNum(row.spend), 0)] as const,
  ));
  const campaignNames = Object.keys(campaignGroups)
    .filter((name) => (campaignSlideSpend.get(name) ?? 0) > 0)
    .sort((a, b) => {
      return campaignSlideSpend.get(b)! - campaignSlideSpend.get(a)! || (a < b ? -1 : a > b ? 1 : 0);
    });
  // Ad-set slides (Phase A2 below) skip rows for any campaign excluded above.
  const keptCampaignNames = new Set(campaignNames);

  // ── Phase A1: campaign summary slides ────────────────────────────────
  // Collected alongside the slides below — see ObjectiveWarning's doc
  // comment for what "low confidence" means and why it's surfaced here.
  const objectiveWarnings: ObjectiveWarning[] = [];

  const weeklyReachPeriod: DateRangeIso | undefined = isCalendarSpanReport ? mtdCalendarRange : displayWeeklyRange ?? resolvedWeeklyRange;
  const weeklyReachOpts: ReachAggregationOptions | undefined =
    metaCampaignPeriodReach && weeklyReachPeriod
      ? { metaCampaignPeriodReach, periodRange: weeklyReachPeriod, scope: "campaign" }
      : undefined;

  const campaignSlides: CampaignSlideData[] = campaignNames.map((campaignName) => {
    const campRows = campaignGroups[campaignName];

    let totalSpend = 0;
    let totalImpr = 0;
    let totalConversions = 0;
    campRows.forEach((row) => {
      totalSpend += parseCellNum(row.spend);
      totalImpr += parseCellNum(row.impressions);
      totalConversions += parseCellNum(row.results);
    });
    const campRaw = campaignRawGroups[campaignName] ?? [];
    const totalReach = aggregateReach(campRaw, weeklyReachOpts);
    const { ctr: blendedCtr, cpc: blendedCpc } = combinedCtrCpcFromRows(campRaw.length > 0 ? campRaw : campRows);
    const googleKey = platformAdapter.googleKeyForCampaign(campaignName, googleContext);
    const campaignObjective = platformAdapter.slideObjective(campaignName, googleContext, campaignObjectiveMap);
    const campaignRaw = campaignRawGroups[campaignName] ?? [];
    const resultDisplay = platformAdapter.groupedResultDisplay(
      campRows,
      campaignRaw,
      campaignName,
      googleContext,
      campaignObjectiveMap,
      currencySymbol,
      { spend: totalSpend, conversions: totalConversions },
    );
    const { resultLabel, costLabel } = resultDisplay;
    let { resultValue, cprValue } = resultDisplay;
    if (resultLabel === "REACH" && totalReach > 0) {
      resultValue = fmtNumber(totalReach);
      cprValue =
        totalSpend > 0 ? fmtCurrency2dp((totalSpend * 1000) / totalReach, currencySymbol) : "—";
    }
    if (platformAdapter.shouldEmitObjectiveWarnings(campRows)) {
      objectiveWarnings.push({ campaignName, detectedLabel: resultLabel });
    }

    const avgFreq = totalReach > 0 && totalImpr > 0 ? totalImpr / totalReach : 0;

    const statusIndicator = hasDeliveryStatusData
      ? campaignStatusIndicator(campRows.map((r) => r.delivery_status))
      : null;

    const metrics: SlideMetrics = {
      spend: fmtCurrency(totalSpend, currencySymbol),
      reach: fmtNumber(totalReach),
      impressions: fmtNumber(totalImpr),
      results: resultValue,
      ctr: blendedCtr > 0 ? fmtPercent(blendedCtr) : "—",
      cpr: cprValue,
      cpc: blendedCpc > 0 ? fmtCurrency2dp(blendedCpc, currencySymbol) : "—",
    };

    // The campaign template's 8 fixed card slots — automatically assigned by
    // objective (slot-assignment.ts's buildMetaSlots), or built from the
    // wizard's own selectedMetrics — see computeMetaSlideMetrics above.
    const { dynamicMetrics, additionalMetricsSlide } = computeMetaSlideMetrics(
      {
        resultLabel,
        costLabel,
        spend: metrics.spend,
        reach: metrics.reach,
        impressions: metrics.impressions,
        ctr: metrics.ctr,
        resultValue,
        cprValue,
        cpc: metrics.cpc,
      },
      campaignRawGroups[campaignName] ?? [],
      campaignObjective,
      campaignName,
      googleKey,
    );

    return {
      kind: "campaign" as const,
      campaignName,
      resultLabel,
      costLabel,
      metrics,
      dateRangeLine: globalWeekDateRange + freqLine(avgFreq),
      avgFreq,
      statusIndicator,
      dynamicMetrics,
      additionalMetricsSlide,
      ai: {
        ctx: campaignName,
        dateRange: globalWeekDateRange,
        spend: metrics.spend,
        reach: metrics.reach,
        impressions: metrics.impressions,
        // Reuses resultValue/metrics.results — the same objective-aware
        // count slot 4's own card shows (getGroupedResultDisplayForObjective
        // above) — never a separately-summed raw r.results total, which can
        // legitimately disagree with the slide (e.g. it includes rows whose
        // own resolved objective differs from the campaign's assigned one).
        // The reported bug: AI text said "35 purchases" while the slide's
        // own PURCHASES card read 0, because this used to sum raw r.results
        // regardless of objective.
        results: resultValue,
        cpr: metrics.cpr, // see file header: reuses the correctly-computed display value
        ctr: metrics.ctr,
        cpc: metrics.cpc,
        cpm: fmtCpm(totalSpend, totalImpr, currencySymbol),
        resultLabel,
        costLabel,
        freq: avgFreq,
        resultsNum: parseCellNum(resultValue),
        hasResults: parseCellNum(resultValue) > 0,
        reachEstimated: isEstimatedReach(campaignRaw.length ? campaignRaw : campRows, weeklyReachOpts),
        spendNum: totalSpend,
        isInactive: statusIndicator !== null,
      },
    };
  });

  // An ad set below this total-MTD-spend threshold isn't worth its own
  // slide — still rolled into the campaign summary's totals above, just not
  // broken out individually. A flat threshold in the account's own
  // currency (no FX conversion table anywhere in this app — currency here
  // is a display symbol only), matching the "$1 or equivalent" spec as
  // literally as this codebase's single-currency-per-account model allows.
  const MIN_ADSET_MTD_SPEND_FOR_SLIDE = 1;

  // ── Phase A2: individual ad set slides ───────────────────────────────────
  // Deselecting an ad set in the wizard only removes ITS OWN slide here —
  // see BuildReportDataInput.selectedAdSets's doc comment for why this
  // can't be allowed to reach mtdDailyRows/weeklyRows/mtdRows.
  //
  // A single-ad-set campaign's slide is opt-in, not automatic: the wizard
  // defaults it to unchecked (its own slide would be identical to the
  // campaign slide), but checking it explicitly requests one anyway — so
  // when a real selection is present, selection alone decides. Only when
  // NO selection info was ever sent (selectedAdSetsSet === null — an older
  // caller, or a test that doesn't pass selectedAdSets at all) does the
  // engine fall back to its own old default of skipping single-ad-set
  // campaigns automatically.
  const selectedAdSetsSet = selectedAdSets != null ? new Set(selectedAdSets) : null;
  const adSetSlides: AdSetSlideData[] = [];
  sortedWeeklyRows.forEach((row) => {
    const campaignName = String(row.campaign_name || "Campaign").trim();
    const adSetName = String(row.ad_set_name || "").trim();
    if (!keptCampaignNames.has(campaignName)) return; // zero weekly spend — no campaign slide, so no ad-set slides either
    if (selectedAdSetsSet) {
      if (!selectedAdSetsSet.has(adSetKey(campaignName, adSetName))) return; // not selected (or deselected)
    } else {
      const campAdSetCount = campaignGroups[campaignName]?.length || 0;
      if (campAdSetCount <= 1) return; // no selection info — single ad set covered by the campaign slide by default
    }

    // Archived ad sets never get their own slide regardless of spend — a
    // more final state than merely paused/inactive, which still can.
    if (isArchivedDeliveryStatus(row.delivery_status)) return;
    // Total MTD spend (not just this row's weekly spend) below threshold —
    // too small to warrant breaking out on its own slide.
    const mtdSpend = mtdAdSetSpend[adSetKey(campaignName, adSetName)] || 0;
    if (mtdSpend < MIN_ADSET_MTD_SPEND_FOR_SLIDE) return;

    // Reads the PARENT campaign's own objective (Step 0's single source of
    // truth), not this ad set's own individually-resolved result_type — so
    // every ad-set slide under one campaign always agrees with that
    // campaign's own summary slide and with the Combined Total table.
    // normalizeCampaignName matches the map's own normalized keys (see
    // buildCampaignObjectiveMap) — same case-sensitivity fix as above.
    const googleKey = platformAdapter.googleKeyForCampaign(campaignName, googleContext);
    const campaignObjective = platformAdapter.slideObjective(campaignName, googleContext, campaignObjectiveMap);
    const adSetRaw = adSetRawGroups[adSetKey(campaignName, adSetName)] ?? [];
    const blendSource = adSetRaw.length > 0 ? adSetRaw : [row];
    let adSetSpend = 0;
    let adSetImpr = 0;
    blendSource.forEach((r) => {
      adSetSpend += parseCellNum(r.spend);
      adSetImpr += parseCellNum(r.impressions);
    });
    if (adSetSpend <= 0) return;
    const adSetReachOpts: ReachAggregationOptions = { ...weeklyReachOpts, scope: "adset" };
    const adSetReach = aggregateReach(blendSource, adSetReachOpts);
    const { resultLabel, costLabel, resultValue, cprValue } = platformAdapter.singleRowResultDisplay(
      row,
      adSetRaw,
      campaignName,
      googleContext,
      campaignObjectiveMap,
      currencySymbol,
    );
    const rowFreq = adSetReach > 0 && adSetImpr > 0 ? adSetImpr / adSetReach : rowFrequency(row);
    const statusIndicator = hasDeliveryStatusData ? deliveryStatusIndicator(row.delivery_status) : null;

    const { ctr: blendedCtr, cpc: blendedCpc } = combinedCtrCpcFromRows(blendSource);

    const metrics: SlideMetrics = {
      spend: fmtCurrency(adSetSpend, currencySymbol),
      reach: fmtNumber(adSetReach),
      impressions: fmtNumber(adSetImpr),
      results: resultValue,
      ctr: blendedCtr > 0 ? fmtPercent(blendedCtr) : "—",
      cpr: cprValue,
      cpc: blendedCpc > 0 ? fmtCurrency2dp(blendedCpc, currencySymbol) : "—",
    };

    const { dynamicMetrics, additionalMetricsSlide } = computeMetaSlideMetrics(
      {
        resultLabel,
        costLabel,
        spend: metrics.spend,
        reach: metrics.reach,
        impressions: metrics.impressions,
        ctr: metrics.ctr,
        resultValue,
        cprValue,
        cpc: metrics.cpc,
      },
      adSetRawGroups[adSetKey(campaignName, adSetName)] ?? [],
      campaignObjective,
      campaignName,
      googleKey,
    );

    adSetSlides.push({
      kind: "adset",
      campaignName,
      adSetName,
      resultLabel,
      costLabel,
      metrics,
      dateRangeLine: globalWeekDateRange + freqLine(rowFreq),
      rowFreq,
      statusIndicator,
      dynamicMetrics,
      additionalMetricsSlide,
      ai: {
        ctx: campaignName + (adSetName ? " / " + adSetName : ""),
        dateRange: globalWeekDateRange,
        // Reuses `metrics`/resultValue/cprValue — the exact same slot 1-6
        // values this ad set's own card slots show (getSingleRowResultDisplayForObjective
        // above), never the row's own raw spend/reach/impressions/results/
        // ctr/cpc fields directly, which can disagree when this row's own
        // resolved objective differs from the campaign's assigned one.
        spend: metrics.spend,
        reach: metrics.reach,
        impressions: metrics.impressions,
        results: resultValue,
        cpr: metrics.cpr,
        ctr: metrics.ctr,
        cpc: metrics.cpc,
        cpm: fmtCpm(adSetSpend, adSetImpr, currencySymbol),
        resultLabel,
        costLabel,
        freq: rowFreq,
        resultsNum: parseCellNum(resultValue),
        hasResults: parseCellNum(resultValue) > 0,
        entityLabel: platform === "GOOGLE" ? "ad group" : "ad set",
        reachEstimated: isEstimatedReach(blendSource, adSetReachOpts),
        spendNum: adSetSpend,
        isInactive: statusIndicator !== null,
      },
    });
  });

  // ── Visual chart slide (last 30 days) ───────────────────────────────────
  const chart = buildLast30DaysChartSlide({
    filteredMtdDailyRows,
    dateBoundsRows: mtdDailyRows,
    monthlyLabelRange,
    chartRange,
    now,
    timezone,
    campaignObjectiveMap,
    hasDeliveryStatusData,
    currencySymbol,
    reportType,
    mtdRow,
    slideCampaignNames: campaignNames,
    resultCountingMode,
    pinnedCampaignObjectiveKeys,
    metaCampaignPeriodReach,
  });

  return {
    isPaused: false,
    platform,
    reportType,
    cover,
    campaignSlides,
    adSetSlides: orderSlidesBySpend(adSetSlides),
    // The legacy creative prototype is not a launched section of standard reports.
    creative: isLaunchReportTypeEnabled("CREATIVE") ? buildCreativeSections(globalWeekDateRange, primaryRawRows) : null,
    creativeOnly: false,
    pausedMessage: null,
    chart,
    periodRow,
    mtdRow,
    tableHeaderLabels,
    combinedTotalStory,
    calculationContext,
    fileDateRange,
    objectiveWarnings,
    mtdSpendTotal,
  };
}

// ────────────────────── Previous Month Summary reports ─────────────────────
//
// A minimal, parallel data pipeline from buildReportData above — used only
// when the uploaded MTD Daily CSV has no usable current-period data at all
// (validate.ts's noCampaignData) but the client has Previous Month Data on
// file. There is no current-month data to build campaign/ad-set slides, a
// health score, or an MTD chart from, so this deliberately builds none of
// that: campaignSlides/adSetSlides stay empty and chart stays null, which
// render.ts's own campaign/ad-set/chart loop (guarded by `!data.isPaused`)
// already renders as "nothing" for free — no render.ts changes needed. The
// Combined Total table's own MTD row is forced hidden by hard-coding the
// Period row's sameMonthAsCurrentMTD true (see TableRowData's own doc
// comment on that field: "hides the MTD row entirely... rather than show
// two near-identical rows" — true here because there IS no current-month
// row worth showing), and the Metric Guide legend slide falls back to the
// template's own static content, exactly as it already does for any report
// with no dynamic metric selection (see collectLegendEntries/
// buildLegendSlideXml). reportType is left "WEEKLY" purely for
// buildTableSlideXml's/buildCoverSlideXml's own internal branching (neither
// treats it specially beyond the "MONTHLY hides the Period row" case, which
// doesn't apply here) — never written to the database as the stored
// Report.reportType, which the caller (route.ts) sets independently.
export interface BuildPreviousMonthSummaryReportDataInput {
  accountName: string;
  currencySymbol: string;
  timezone: string;
  /** Raw column-mapped rows from the client's Previous Month Data upload — see lib/nre/previous-month-data.ts. Must be non-empty; the caller is responsible for confirming Client.previousMonthDataUrl produced real rows before calling this. */
  periodRows: NreRow[];
  platform?: Platform;
  now?: Date;
}

export function buildPreviousMonthSummaryReportData(input: BuildPreviousMonthSummaryReportDataInput): ReportData {
  const { accountName, currencySymbol, timezone, periodRows, platform: platformInput, now = new Date() } = input;
  const platform = platformInput ?? "META";

  const objectiveMap = buildCampaignObjectiveMap(periodRows as MetricRow[]);
  const periodRow: TableRowData = {
    ...computeTableRow(periodRows as MetricRow[], currencySymbol, false, objectiveMap, now, undefined, timezone),
    sameMonthAsCurrentMTD: true,
  };
  const mtdCalendarRange = computeMtdRangeIso([], now, timezone);
  const mtdRow = computeTableRow([], currencySymbol, true, new Map(), now, mtdCalendarRange, timezone);
  const tableHeaderLabels: TableHeaderLabels = {
    resultColumns: periodRow.resultColumns.map((c) => ({ label: c.label, costLabel: c.costLabel })),
  };

  const reportDateStr = formatCoverReportDate(periodRows, now, timezone);

  return {
    isPaused: false,
    platform,
    reportType: "WEEKLY",
    cover: {
      accountName,
      reportDate: reportDateStr,
      dateRange: periodRow.fullMonthLabel,
      healthBadge: "📅 Previous Month Summary",
      healthScore: 0,
      budgetSummary: "",
    },
    campaignSlides: [],
    adSetSlides: [],
    pausedMessage: null,
    chart: null,
    periodRow,
    mtdRow,
    tableHeaderLabels,
    combinedTotalStory: undefined,
    fileDateRange: periodRow.fullMonthLabel,
    objectiveWarnings: [],
    mtdSpendTotal: 0,
  };
}

// ─────────────────────────── Comparison reports ────────────────────────────
//
// A separate, parallel data pipeline from buildReportData above — comparison
// reports don't have a "weekly vs MTD" split, a health score, ad-set slides,
// or an MTD chart; they split the same MTD Daily CSV into two arbitrary
// custom date windows (Period A/B) and compare one campaign against itself
// across both. Deliberately not threaded through buildReportData's own
// reportType branches (WEEKLY/MONTHLY) — see comparison-slides.ts, which
// renders this output with its own from-scratch OOXML slide builders,
// entirely independent of fill-tags.ts's template-based campaign/ad-set/
// chart slide rendering.

/** One metric's raw numeric value alongside its already-formatted display string — comparison-slides.ts renders `formatted`; buildComparisonReportData's own % change math (see computeChange) uses `value`. */
export interface ComparisonMetricValue<T extends number | null = number> {
  estimated?: boolean;
  value: T;
  formatted: string;
}

export interface ComparisonMetricSet<T extends number | null = number> {
  spend: ComparisonMetricValue;
  reach: ComparisonMetricValue<T>;
  results: ComparisonMetricValue<T>;
  cpr: ComparisonMetricValue<T>;
}

export type ComparisonDirection = "up" | "down" | "flat" | "new";

/**
 * A null percentage with "new" indicates a known zero baseline and a positive
 * current value. Null with "flat" means unavailable. Two observed zeros give 0%.
 */
export interface ComparisonChange {
  percent: number | null;
  direction: ComparisonDirection;
}

export interface ComparisonChanges {
  spend: ComparisonChange;
  reach: ComparisonChange;
  results: ComparisonChange;
  cpr: ComparisonChange;
}

export interface ComparisonCampaignData {
  additionalMetrics?: ComparisonExtraMetric[];
  campaignName: string;
  /** The campaign's own resultLabel (e.g. "PURCHASES") — Period A's detected objective wins when Period A has any rows for this campaign, since that's the more current/relevant period; falls back to Period B's when Period A is empty (a campaign that ran only in the earlier period). */
  objective: string;
  costLabel: string;
  metricsA: ComparisonMetricSet<number | null>;
  metricsB: ComparisonMetricSet<number | null>;
  changes: ComparisonChanges;
  narrative?: import("./report-client-narrative").ClientNarrative;
}

export interface ComparisonReportData {
  comparisonLabel?: string;
  periodATitle?: string;
  periodBTitle?: string;
  /** True only when BOTH periods have zero total spend across every campaign — mirrors ReportData.isPaused's "nothing to report" meaning, adapted for two periods instead of one. */
  isPaused: boolean;
  accountName: string;
  reportDate: string;
  /** e.g. "Aug 1 - Aug 6, 2026" — see dates.ts's getComparisonPeriodLabel. */
  periodALabel: string;
  periodBLabel: string;
  campaigns: ComparisonCampaignData[];
  totals: {
    metricsA: ComparisonMetricSet<number | null>;
    metricsB: ComparisonMetricSet<number | null>;
    changes: ComparisonChanges;
  };
}

export interface BuildComparisonReportDataInput {
  accountName: string;
  currencySymbol: string;
  timezone: string;
  /** Raw column-mapped rows from the "MTD Daily CSV" upload — comparison reports read directly from this, not from splitMtdDaily's weekly/MTD split, since Period A/B are arbitrary wizard-picked windows. */
  mtdDailyRows: NreRow[];
  /** Optional stored Previous Month Data — fills Period B dates missing from mtdDailyRows. */
  periodBSupplementalRows?: NreRow[];
  /** See BuildReportDataInput.selectedCampaigns — same semantics. */
  selectedCampaigns?: string[] | null;
  periodA: DateRangeIso;
  periodB: DateRangeIso;
  now?: Date;
  platform?: Platform;
  /** CSV headers — required for Google comparison objective labels (campaign-type slots). */
  csvHeaders?: string[];
  comparisonMetricKeys?: string[];
  campaignObjectives?: Record<string, { resultLabel: string; costLabel: string }>;
}

function filterRowsByDateRange<T extends NreRow>(rows: T[], range: DateRangeIso): T[] {
  const startTs = Date.parse(range.startIso + "T00:00:00Z");
  const endTs = Date.parse(range.endIso + "T00:00:00Z");
  return rows.filter((row) => {
    const d = parseDate(getRowDate(row));
    if (!d) return false;
    const ts = Date.UTC(d.year, d.month - 1, d.day);
    return ts >= startTs && ts <= endTs;
  });
}

/** Groups a date-filtered row set into per-campaign AggRow arrays — aggregateRows itself groups by campaign+ad-set (and runs the same 4-step objective-detection/correction chain every other report type relies on); this just re-groups its output by campaign alone, matching buildReportData's own campaignGroups pattern above. */
function groupAggRowsByCampaign(rows: NreRow[]): Record<string, AggRow[]> {
  const agg = aggregateRows(rows);
  const byCampaign: Record<string, AggRow[]> = {};
  agg.forEach((row) => {
    const name = (row.campaign_name || "Unknown Campaign").trim();
    (byCampaign[name] ??= []).push(row);
  });
  return byCampaign;
}

function groupRawRowsByCampaign(rows: NreRow[]): Record<string, NreRow[]> {
  const byCampaign: Record<string, NreRow[]> = {};
  rows.forEach((row) => {
    const name = (row.campaign_name || "Unknown Campaign").trim();
    (byCampaign[name] ??= []).push(row);
  });
  return byCampaign;
}

/**
 * Comparison Report's per-period, per-campaign totals for a campaign's ONE
 * assigned objective (from campaignObjectiveMap — see buildComparisonReportData
 * below). Single source of truth fix: this used to be pickPrimaryGroup,
 * which independently re-detected each PERIOD's own objective from
 * getResultGroups/resolveObjective — a campaign could show one objective
 * for Period A and a completely different one for Period B (both from the
 * SAME campaign), and neither was guaranteed to match what that campaign's
 * own slide or the Combined Total table displayed. Reusing
 * resultValueForObjective (the exact per-row correction
 * groupResultsByCampaignObjective already uses for the Combined Total
 * table's MTD/Previous Month rows) means a campaign with multiple ad sets —
 * one individually leaning toward a different objective than the campaign's
 * overall assigned one — can't have that mismatched ad set's own count
 * inflate this total either. `rows` may be empty (this campaign didn't run
 * at all in this period) — count/cpr are both simply 0 in that case, same
 * as pickPrimaryGroup's own null-for-empty behavior once formatted.
 */
function comparisonObjectiveTotals(
  rows: MetricRow[],
  objective: ResultLabels,
  resultCountingMode: ResultCountingMode = "standard",
  reachOpts?: ReachAggregationOptions,
): { count: number; cpr: number } {
  const totals = aggregateObjectiveRows(rows, objective.resultLabel, resultCountingMode);
  let count = totals.results;
  const totalReach = rows.length > 0 ? aggregateReach(rows, reachOpts) : 0;
  if (objective.resultLabel === "REACH") count = totalReach;
  const cpr = objective.resultLabel === "REACH" ? (count > 0 ? totals.spend * 1000 / count : 0) : totals.cpr ?? 0;
  return { count, cpr };
}

function comparisonMetricSet(
  spend: number, reach: number | null, results: number | null, cpr: number | null,
  currencySymbol: string, estimatedReach = false,
): ComparisonMetricSet<number | null> {
  return {
    spend: { value: spend, formatted: fmtCurrency(spend, currencySymbol) },
    reach: { value: reach, formatted: reach === null ? "N/A" : fmtNumber(reach), ...(reach !== null && estimatedReach ? { estimated: true } : {}) },
    results: { value: results, formatted: results === null ? "N/A" : fmtNumber(results) },
    cpr: { value: cpr, formatted: cpr === null ? "N/A" : cpr > 0 ? fmtCurrency2dp(cpr, currencySymbol) : "—" },
  };
}

/** `change = ((A - B) / B) * 100`, with the product spec's two documented special cases: B = 0 (and A != 0) reads "New" (percent: null); both zero reads flat/0%, not "New" (see ComparisonChange's own doc comment). Positive = improvement (green ↑) and negative = decline (red ↓) for every metric uniformly, including COST PER RESULT — a literal reading of the spec, not a domain-aware "lower cost is better" adjustment. */
function computeChange(a: number | null, b: number | null): ComparisonChange {
  if (a === null || b === null) return { percent: null, direction: "flat" };
  if (b === 0) {
    if (a === 0) return { percent: 0, direction: "flat" };
    return { percent: null, direction: "new" };
  }
  const percent = ((a - b) / b) * 100;
  const direction: ComparisonDirection = percent > 0 ? "up" : percent < 0 ? "down" : "flat";
  return { percent, direction };
}

function sumField(rows: AggRow[], field: "spend" | "reach"): number {
  return rows.reduce((sum, r) => sum + (r[field] || 0), 0);
}

export function buildComparisonReportData(input: BuildComparisonReportDataInput): ComparisonReportData {
  const {
    accountName,
    currencySymbol,
    timezone,
    mtdDailyRows,
    periodBSupplementalRows,
    selectedCampaigns,
    periodA,
    periodB,
    now = new Date(),
    platform = "META",
    csvHeaders,
    comparisonMetricKeys,
    campaignObjectives,
  } = input;

  const isGoogle = platform === "GOOGLE";
  const googleFileObjectiveKey: GoogleObjectiveKey | null = isGoogle
    ? csvHeaders?.length
      ? detectGoogleObjectiveKey(csvHeaders)
      : "search"
    : null;

  const campaignFilteredRows = filterRowsByCampaigns(mtdDailyRows, selectedCampaigns ?? null);
  const supplementalFiltered = periodBSupplementalRows?.length
    ? filterRowsByCampaigns(periodBSupplementalRows, selectedCampaigns ?? null)
    : undefined;
  const rowsA = filterRowsByDateRange(campaignFilteredRows, periodA);
  const rowsB = mergeComparisonPeriodRows(campaignFilteredRows, supplementalFiltered, periodB);

  const byCampaignA = groupAggRowsByCampaign(rowsA);
  const byCampaignB = groupAggRowsByCampaign(rowsB);
  const byCampaignRawA = groupRawRowsByCampaign(rowsA);
  const byCampaignRawB = groupRawRowsByCampaign(rowsB);
  const googleCampaignTypeMap: Map<string, GoogleObjectiveKey> | null =
    isGoogle && csvHeaders?.length
      ? buildGoogleCampaignTypeMap(
          Object.fromEntries(
            Array.from(new Set([...Object.keys(byCampaignRawA ?? {}), ...Object.keys(byCampaignRawB ?? {})])).map(
              (name) => [
                name,
                [...(byCampaignRawA?.[name] ?? []), ...(byCampaignRawB?.[name] ?? [])],
              ],
            ),
          ),
          csvHeaders,
        )
      : null;

  const campaignNames = Array.from(new Set([...Object.keys(byCampaignA), ...Object.keys(byCampaignB)]))
    .filter(name => sumField(byCampaignA[name] ?? [], "spend") > 0 || sumField(byCampaignB[name] ?? [], "spend") > 0).sort((a, b) =>
    sumField(byCampaignA[b] ?? [], "spend") - sumField(byCampaignA[a] ?? [], "spend") || (a < b ? -1 : a > b ? 1 : 0),
  );

  // Single source of truth (reported bug: the chart slide showed "ADD TO
  // CART" for a purchase campaign — same audit flagged Comparison Reports as
  // having their own separate objective-detection logic, since fixed here
  // too) — ONE objective per campaign, covering BOTH periods' rows together,
  // so a campaign can never show Period A under one objective and Period B
  // under a different one purely because each period's own data leaned a
  // different way. Built from every row in this report's scope (both
  // periods combined, campaign-filtered), same aggregateRows-then-classify
  // pipeline every other campaignObjectiveMap in this file uses.
  // Google uses account-wide campaign-type slot labels instead (Phase 3).
  const campaignObjectiveMap = isGoogle
    ? null
    : buildCampaignObjectiveMap(aggregateRows([...rowsA, ...rowsB]));

  for (const [name, objective] of Object.entries(campaignObjectives ?? {})) {
    campaignObjectiveMap?.set(normalizeCampaignName(name), objective);
  }

  const campaigns: ComparisonCampaignData[] = campaignNames.map((campaignName) => {
    const campRowsA = byCampaignA[campaignName] ?? [];
    const campRowsB = byCampaignB[campaignName] ?? [];

    const spendA = sumField(campRowsA, "spend");
    const spendB = sumField(campRowsB, "spend");
    const rawA = byCampaignRawA[campaignName] ?? [];
    const rawB = byCampaignRawB[campaignName] ?? [];
    // Google uses this legacy field for additive clicks.
    const reachA = isGoogle || hasCompleteComparisonReach(rawA) ? aggregateReach(campRowsA) : null;
    const reachB = isGoogle || hasCompleteComparisonReach(rawB) ? aggregateReach(campRowsB) : null;

    const googleKey = googleCampaignTypeMap?.get(campaignName) ?? googleFileObjectiveKey ?? "search";
    const campaignObjective = isGoogle
      ? googleSlideObjectiveLabels(googleKey)
      : campaignObjectiveMap!.get(normalizeCampaignName(campaignName)) ?? {
          resultLabel: "RESULTS",
          costLabel: "COST PER RESULT",
        };
    const objective = campaignObjective.resultLabel;
    const costLabel = campaignObjective.costLabel;
    function periodResults(raw: NreRow[], rows: AggRow[], spend: number, reach: number | null) {
      if (isGoogle) return googleComparisonObjectiveTotals(raw, googleKey, spend);
      if (/^(UNIQUE )?REACH$/i.test(objective)) {
        return { count: reach, cpr: reach === null ? null : reach > 0 ? spend * 1000 / reach : 0 };
      }
      return comparisonObjectiveTotals(rows, campaignObjective);
    }
    const { count: resultsA, cpr: cprA } = periodResults(rawA, campRowsA, spendA, reachA);
    const { count: resultsB, cpr: cprB } = periodResults(rawB, campRowsB, spendB, reachB);

    return {
      campaignName,
      additionalMetrics: buildComparisonExtraMetrics({ rowsA: rawA, rowsB: rawB, keys: comparisonMetricKeys, headers: csvHeaders ?? Object.keys(mtdDailyRows[0]?._raw ?? {}), platform, currencySymbol, objective, costLabel }),
      objective,
      costLabel,
      metricsA: comparisonMetricSet(spendA, reachA, resultsA, cprA, currencySymbol, !isGoogle && isEstimatedReach(rawA)),
      metricsB: comparisonMetricSet(spendB, reachB, resultsB, cprB, currencySymbol, !isGoogle && isEstimatedReach(rawB)),
      changes: {
        spend: computeChange(spendA, spendB),
        reach: computeChange(reachA, reachB),
        results: computeChange(resultsA, resultsB),
        cpr: cprA !== null && cprB !== null && cprA > 0 && cprB > 0 ? computeChange(cprA, cprB) : { percent: null, direction: "flat" },
      },
    };
  });

  // Campaign-specific audience estimates are useful on their own, but even
  // exact counts cannot be combined without an account-level observation.
  const acrossCampaigns = !isGoogle && campaigns.length > 1;
  const overlappingResults = acrossCampaigns && campaigns.some(c => /^(UNIQUE )?REACH$/i.test(c.objective));
  function accountMetrics(key: "metricsA" | "metricsB"): ComparisonMetricSet<number | null> {
    if (campaigns.length === 1) return { ...campaigns[0][key] };
    const spend = campaigns.reduce((sum, c) => sum + c[key].spend.value, 0);
    function sumObserved(metric: "reach" | "results") {
      let sum = 0;
      for (const campaign of campaigns) {
        const value = campaign[key][metric].value;
        if (value === null) return null;
        sum += value;
      }
      return sum;
    }
    const reach = acrossCampaigns || !campaigns.length ? null : sumObserved("reach");
    const results = overlappingResults ? null : sumObserved("results");
    const cpr = results === null ? null : results > 0 ? spend / results : 0;
    return comparisonMetricSet(spend, reach, results, cpr, currencySymbol);
  }
  const metricsA = accountMetrics("metricsA");
  const metricsB = accountMetrics("metricsB");
  function accountChange(key: keyof ComparisonMetricSet): ComparisonChange {
    const a = metricsA[key].value;
    const b = metricsB[key].value;
    if (a === null || b === null || (key === "cpr" && (!a || !b))) return { percent: null, direction: "flat" };
    return computeChange(a, b);
  }

  campaigns.forEach(campaign => { campaign.narrative = comparisonClientNarrative(campaign); });
  return {
    isPaused: metricsA.spend.value === 0 && metricsB.spend.value === 0,
    accountName,
    reportDate: formatCoverReportDate(campaignFilteredRows, now, timezone),
    ...comparisonPeriodDescription(periodA, periodB, now, timezone),
    periodALabel: getComparisonPeriodLabel(periodA.startIso, periodA.endIso),
    periodBLabel: getComparisonPeriodLabel(periodB.startIso, periodB.endIso),
    campaigns,
    totals: {
      metricsA,
      metricsB,
      changes: {
        spend: accountChange("spend"),
        reach: accountChange("reach"),
        results: accountChange("results"),
        cpr: accountChange("cpr"),
      },
    },
  };
}
