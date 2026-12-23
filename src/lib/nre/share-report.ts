import type { DailyPresentation } from "./daily-report-presentation";
import { dailyExtraMetricGuide } from "./daily-extra-metrics";
import type { DailyExtraTable } from "./daily-extra-metrics";
import { allSlideMetrics } from "./metric-pagination";
/**
 * Builds the JSON payload stored in Report.summaryJson for a WEEKLY/MONTHLY
 * report (never called for COMPARISON reports — see reports/route.ts, whose
 * comparison branch keeps writing its own small summary object; the public
 * share page and ComparisonReportData's very different shape are out of
 * scope for this feature).
 *
 * This is a pure, synchronous projection of ReportData + the AI copy map
 * that already exist by the time the report finishes rendering — no new
 * computation, just picking out and reshaping the fields the public share
 * page (app/r/[token]/page.tsx) needs, so that page never has to re-run any
 * NRE aggregation itself.
 *
 * Round J (full-slide share page replica) extends this additively —
 * ad-set slides, the MTD chart, the Metric Guide, and agency/client name —
 * while leaving every existing field's meaning unchanged, so `version`
 * stays 1: an old summaryJson blob is still valid, just missing the new
 * (optional) fields, which the view layer treats as "that section doesn't
 * render" rather than an error.
 */

import type { AiCopy } from "../pptx/fill-tags";
import type { VisualChartSlideModel } from "./visual-chart-slide";
import { collectLegendEntries } from "../pptx/legend-collect";
import { slideAiKey } from "../pptx/slide-keys";
import type { LegendEntry } from "../pptx/legend-slide";
import { projectChartSlideToShareChart } from "./share-chart-projection";
import type {
  AdSetSlideData,
  CampaignSlideData,
  ChartSlideData,
  Platform,
  ReportData,
  ReportType,
  TableHeaderLabels,
  TableRowData,
} from "./report-data";
import { freqLine } from "./report-data";
import type { DynamicMetricValue } from "./dynamic-metrics";
import type { DeliveryStatusIndicator } from "./delivery-status";
import type { HistoricalReportData } from "./historical-report-data";
import type { DayBreakdownReportData } from "./day-breakdown-report-data";
import type { ReportBrandingSettings } from "@/lib/report-branding";

export interface ShareCampaignData {
  reachEstimated?: boolean;
  campaignName: string;
  resultLabel: string;
  dateRange: string;
  /** "Ad Frequency: 2.3x avg" (with a trailing " ⚠️ High" past the same 3.5x threshold the PPT card uses) — "" when there's no frequency data at all (see report-data.ts's freqLine). */
  adFrequency: string;
  statusIndicator: DeliveryStatusIndicator;
  metrics: DynamicMetricValue[];
  /** Multi-Month Historical — per-slide type line above the campaign name. */
  slideReportTypeLabel?: string;
  aiSummary: string;
  aiInsights: string;
}

export interface ShareAdSetData {
  reachEstimated?: boolean;
  campaignName: string;
  adSetName: string;
  resultLabel: string;
  dateRange: string;
  adFrequency: string;
  statusIndicator: DeliveryStatusIndicator;
  metrics: DynamicMetricValue[];
  aiSummary: string;
  aiInsights: string;
}

export interface ShareChartCampaignData {
  name: string;
  spend: number;
  spendLabel: string;
  /** Percentage of totalSpend, 0-100, rounded to 1 decimal place. */
  percentage: number;
  /** 6-hex-digit color, no leading "#" — the same per-campaign color (or the shared grey for a genuine $0 month) the PPT donut ring uses; see chart-slide.ts's ringColorForCampaign. */
  color: string;
  statusIndicator: DeliveryStatusIndicator;
  /**
   * This campaign's own results/cost-per-result, matching the PPT donut's
   * own below-circle text exactly (chart-slide.ts's buildChartSlideXml —
   * same ChartCampaignData.results/resLabel/cpr/cprLabel fields). All four
   * are "" together when this campaign had zero results this month — the
   * share page then shows just the campaign name with no metric lines
   * below it, rather than a hollow "0".
   */
  resultsValueLabel: string;
  resultsLabel: string;
  cprValueLabel: string;
  cprLabel: string;
}

export interface ShareChartSnapshotObjective {
  label: string;
  resultsValue: string;
  cprValue: string;
  cprLabel: string;
  spendFormatted: string;
}

export interface ShareChartSnapshot {
  mode?: "single" | "multi";
  mtdSpendLabel: string;
  primaryResultsValue: string;
  primaryResultsLabel: string;
  primaryCprValue: string;
  primaryCprLabel: string;
  primarySpendFormatted?: string;
  /** @deprecated Legacy field — no longer rendered on chart slides. */
  budgetPctUsed?: string;
  activeCampaignCount: number;
  objectives?: ShareChartSnapshotObjective[];
  objectivesOmittedCount?: number;
}

export interface ShareDonutSegment {
  name: string;
  spendLabel: string;
  percentage: number;
  color: string;
}

export interface ShareChartData {
  /** "[Month] MTD Overview[: MTD date range]" — matches chart-slide.ts title. */
  title: string;
  /** MTD-only subtitle for the combined overview slide. */
  subtitle: string;
  /** Option A — four account-level KPI tiles (MTD only). */
  snapshot: ShareChartSnapshot;
  /** Option B — spend-mix donut segments (top campaigns + Other). */
  donutSegments: ShareDonutSegment[];
  /** Total MTD spend label for donut center. */
  totalSpendLabel: string;
  /** Optional override for the footer insight line under the donut. */
  footerInsight?: string;
  /** Two-panel visual chart layout — budget donuts + result bars. */
  visualSlide?: VisualChartSlideModel;
  /** @deprecated Legacy bar-chart rows — kept for old share JSON; new reports use donutSegments. */
  summaryLine?: string;
  /** @deprecated Legacy bar-chart rows. */
  campaigns?: ShareChartCampaignData[];
}

export interface ShareReportData {
  metaContent?: import("./meta-report-content/types").MetaContentPresentation;
  /** Bumped only if this shape ever needs a breaking change — lets the share page detect and reject an old/foreign JSON blob instead of rendering garbage. */
  reportTheme?: "DARK" | "LIGHT";
  version: 1;
  accountName: string;
  platform: Platform;
  reportType: ReportType | "HISTORICAL" | "DAY_BREAKDOWN";
  isPaused: boolean;
  pausedMessage: string | null;
  fileDateRange: string;
  cover: {
    reportDate: string;
    dateRange: string;
    healthBadge: string;
    healthScore: number;
    budgetSummary: string;
  };
  campaigns: ShareCampaignData[];
  adSets: ShareAdSetData[];
  chart: ShareChartData | null;
  tableHeaderLabels: TableHeaderLabels;
  periodRow: TableRowData;
  mtdRow: TableRowData;
  /** Multi-Month Historical — one row per calendar month for the final comparison table. */
  historicalComparisonRows?: TableRowData[];
  historicalCharts?: ShareChartData[];
  dailyAdditionalTables?: DailyExtraTable[];
  dailyPresentation?: DailyPresentation;
  dailyExcludedMetricKeys?: string[];
  /** Optional one-line Combined Total story (older share JSON omits this). */
  combinedTotalStory?: string;
  metricGuide: LegendEntry[];
  /** Account/agency name from User.agencyName — null when the generating user never set one (see reports/route.ts). Drives the cover slide "Prepared by" line. */
  agencyName: string | null;
  /** Snapshotted at generation — controls NextReport vs agency vs hidden branding on share links. */
  reportBranding?: ReportBrandingSettings;
  generatedAt: string;
  /** Which sections appear on the live link / regenerated PPT — all true when omitted (legacy reports). */
  visibility?: ShareVisibility;
  /** ISO timestamp when the agency last published edits from the pre-share editor. */
  publishedAt?: string | null;
  /** Optional note when delivery metrics came from API and Results from a manual export. */
  dataImportNote?: string;
}

export interface ShareVisibility {
  cover: boolean;
  overview: boolean;
  combinedTotal: boolean;
  metricGuide: boolean;
  campaigns: Record<string, boolean>;
  adSets: Record<string, boolean>;
}

export function defaultShareVisibility(data: Pick<ShareReportData, "campaigns" | "adSets">): ShareVisibility {
  return {
    cover: true,
    overview: true,
    combinedTotal: true,
    metricGuide: true,
    campaigns: Object.fromEntries(data.campaigns.map((c) => [c.campaignName, true])),
    adSets: Object.fromEntries(data.adSets.map((a) => [adSetVisibilityKey(a.campaignName, a.adSetName), true])),
  };
}

export function adSetVisibilityKey(campaignName: string, adSetName: string): string {
  return `${campaignName}\0${adSetName}`;
}

/** Applies visibility flags for the public share page and regenerated PPT. */
export function applyShareVisibility(data: ShareReportData): ShareReportData {
  const vis = data.visibility ?? defaultShareVisibility(data);
  return {
    ...data,
    campaigns: data.campaigns.filter((c) => vis.campaigns[c.campaignName] !== false),
    adSets: data.adSets.filter((a) => vis.adSets[adSetVisibilityKey(a.campaignName, a.adSetName)] !== false),
    chart: vis.overview ? data.chart : null,
    visibility: vis,
  };
}

/** Extra fields the caller (reports/route.ts) already has in scope but that don't live on ReportData itself. */
export interface ShareReportExtras {
  currencySymbol?: string;
  agencyName?: string | null;
  reportBranding?: ReportBrandingSettings;
  dataImportNote?: string;
}

const FALLBACK_AI_COPY: AiCopy = {
  summary: "",
  insights: "",
};

/** Strips freqLine's leading "\n" (it's designed to be appended straight onto a date-range line in the PPT) so the share page can lay the two out as independent lines/elements instead. "" stays "" (no frequency data). */
function adFrequencyLabel(freq: number): string {
  const line = freqLine(freq);
  return line ? line.slice(1) : "";
}

function buildShareChart(chart: ChartSlideData | null, _mtdRow: TableRowData, currencySymbol: string): ShareChartData | null {
  if (!chart) return null;
  return projectChartSlideToShareChart(chart, currencySymbol);
}

/** Only ever called for the WEEKLY/MONTHLY pipeline (ReportData) — see this file's header. */
export function buildShareReportData(
  data: ReportData,
  aiCopyBySlideKey: Map<string, AiCopy>,
  now: Date = new Date(),
  extras: ShareReportExtras = {},
): ShareReportData {
  const currencySymbol = extras.currencySymbol ?? "$";

  const campaigns: ShareCampaignData[] = data.campaignSlides.map((slide: CampaignSlideData) => {
    const ai = aiCopyBySlideKey.get(slideAiKey(slide)) ?? FALLBACK_AI_COPY;
    return {
      campaignName: slide.campaignName,
      resultLabel: slide.resultLabel,
      dateRange: slide.ai.dateRange,
      adFrequency: adFrequencyLabel(slide.avgFreq),
      statusIndicator: slide.statusIndicator,
      // Round I — dynamicMetrics may now contain null entries (a slot the
      // uploaded CSV genuinely has no data for); the share page's metric
      // grid only ever renders real, CSV-backed metrics, so nulls are
      // dropped here rather than threaded through as empty cards.
      reachEstimated: slide.ai.reachEstimated,
      metrics: allSlideMetrics(slide),
      aiSummary: ai.summary,
      aiInsights: ai.insights,
    };
  });

  const adSets: ShareAdSetData[] = data.adSetSlides.map((slide: AdSetSlideData) => {
    const ai = aiCopyBySlideKey.get(slideAiKey(slide)) ?? FALLBACK_AI_COPY;
    return {
      campaignName: slide.campaignName,
      adSetName: slide.adSetName,
      resultLabel: slide.resultLabel,
      dateRange: slide.ai.dateRange,
      adFrequency: adFrequencyLabel(slide.rowFreq),
      statusIndicator: slide.statusIndicator,
      reachEstimated: slide.ai.reachEstimated,
      metrics: allSlideMetrics(slide),
      aiSummary: ai.summary,
      aiInsights: ai.insights,
    };
  });

  return {
    version: 1,
    metaContent: data.metaContent,
    accountName: data.cover.accountName,
    platform: data.platform,
    reportType: data.reportType,
    isPaused: data.isPaused,
    pausedMessage: data.pausedMessage,
    fileDateRange: data.fileDateRange,
    cover: {
      reportDate: data.cover.reportDate,
      dateRange: data.cover.dateRange,
      healthBadge: "",
      healthScore: data.cover.healthScore,
      budgetSummary: data.cover.budgetSummary,
    },
    campaigns,
    adSets,
    chart: buildShareChart(data.chart, data.mtdRow, currencySymbol),
    tableHeaderLabels: data.tableHeaderLabels,
    periodRow: data.periodRow,
    mtdRow: data.mtdRow,
    combinedTotalStory: data.combinedTotalStory,
    metricGuide: collectLegendEntries(data),
    agencyName: extras.agencyName ?? null,
    reportBranding: extras.reportBranding,
    generatedAt: now.toISOString(),
    visibility: defaultShareVisibility({ campaigns, adSets }),
    publishedAt: null,
    ...(extras.dataImportNote ? { dataImportNote: extras.dataImportNote } : {}),
  };
}

const EMPTY_TABLE_ROW: TableRowData = {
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

/** Stable share/review key for a historical month slide — must match regenerate-report.ts lookups. */
export function historicalSlideShareKey(slide: CampaignSlideData): string {
  const month = slide.ai.dateRange || "Month";
  return `${month} — ${slide.campaignName}`;
}

function historicalSlideReportTypeLabel(performanceHeader?: string): string | undefined {
  if (!performanceHeader) return undefined;
  return performanceHeader
    .replace(/^YOUR /, "")
    .replace(/ PERFORMANCE REPORT$/, " Performance Report")
    .replace(/ MONTH TOTAL$/, " Month Total")
    .replace(/^([A-Z]+)/, (word) => word.charAt(0) + word.slice(1).toLowerCase());
}

/** Daily share payload: period totals, daily tables and trend; retains legacy row compatibility. */
export function buildDayBreakdownShareReportData(
  data: DayBreakdownReportData,
  now: Date = new Date(),
  extras: ShareReportExtras = {},
): ShareReportData {
  return {
    version: 1,
    accountName: data.accountName,
    platform: data.platform,
    reportType: "DAY_BREAKDOWN",
    isPaused: data.isPaused,
    pausedMessage: data.isPaused ? "No campaign spend found in the selected date range." : null,
    fileDateRange: data.rangeLabel,
    cover: {
      reportDate: data.reportDate,
      dateRange: data.rangeLabel,
      healthBadge: "Daily",
      healthScore: 0,
      budgetSummary: "",
    },
    campaigns: [],
    adSets: [],
    chart: null,
    tableHeaderLabels: data.tableHeaderLabels,
    periodRow: EMPTY_TABLE_ROW,
    mtdRow: EMPTY_TABLE_ROW,
    historicalComparisonRows: data.dayRows,
    dailyAdditionalTables: data.additionalTables,
    dailyPresentation: data.presentation,
    dailyExcludedMetricKeys: data.dailyExcludedMetricKeys,
    metricGuide: dailyExtraMetricGuide(data.additionalTables, data.tableHeaderLabels.resultColumns, data.dailyExcludedMetricKeys),
    agencyName: extras.agencyName ?? null,
    reportBranding: extras.reportBranding,
    generatedAt: now.toISOString(),
    visibility: {
      cover: true,
      overview: false,
      combinedTotal: data.dayRows.length > 0,
      metricGuide: true,
      campaigns: {},
      adSets: {},
    },
  };
}

/** Share-page payload for Multi-Month Historical reports — parallel to buildShareReportData. */
export function buildHistoricalShareReportData(
  data: HistoricalReportData,
  aiCopyBySlideKey: Map<string, AiCopy>,
  now: Date = new Date(),
  extras: ShareReportExtras = {},
): ShareReportData {
  const campaigns: ShareCampaignData[] = data.slides.map((slide) => {
    const key = historicalSlideShareKey(slide);
    const ai = aiCopyBySlideKey.get(`campaign:${key}`) ?? { summary: "", insights: "" };
    return {
      campaignName: key,
      resultLabel: slide.resultLabel,
      dateRange: slide.dateRangeLine.split("\n")[0]?.trim() ?? slide.dateRangeLine,
      adFrequency: adFrequencyLabel(slide.avgFreq),
      statusIndicator: slide.statusIndicator,
      reachEstimated: slide.ai.reachEstimated,
      metrics: allSlideMetrics(slide),
      slideReportTypeLabel: historicalSlideReportTypeLabel(slide.performanceHeader),
      aiSummary: ai.summary,
      aiInsights: ai.insights,
    };
  });

  return {
    version: 1,
    metaContent: data.metaContent,
    accountName: data.accountName,
    platform: data.platform,
    reportType: "HISTORICAL",
    isPaused: data.isPaused,
    pausedMessage: data.isPaused ? "No campaign spend found in the selected months." : null,
    fileDateRange: data.monthsLabel,
    cover: {
      reportDate: data.reportDate,
      dateRange: data.monthsLabel,
      healthBadge: "Multi-Month",
      healthScore: 0,
      budgetSummary: "",
    },
    campaigns,
    adSets: (data.adSetSlides ?? []).map(slide => {
      const campaignName = `${slide.ai.dateRange || "Month"} — ${slide.campaignName}`;
      const ai = aiCopyBySlideKey.get(`adset:${campaignName}/${slide.adSetName}`) ?? { summary: "", insights: "" };
      return { campaignName, adSetName: slide.adSetName, resultLabel: slide.resultLabel, dateRange: slide.dateRangeLine.split("\n")[0], adFrequency: adFrequencyLabel(slide.rowFreq), statusIndicator: slide.statusIndicator, reachEstimated: slide.ai.reachEstimated, metrics: allSlideMetrics(slide), aiSummary: ai.summary, aiInsights: ai.insights };
    }),
    chart: null,
    historicalCharts: (data.monthlyCharts ?? []).map(item => projectChartSlideToShareChart(item.chart, data.currencySymbol ?? "$")),
    tableHeaderLabels: data.tableHeaderLabels,
    periodRow: EMPTY_TABLE_ROW,
    mtdRow: EMPTY_TABLE_ROW,
    historicalComparisonRows: data.comparisonRows,
    metricGuide: collectLegendEntries({ platform: data.platform, campaignSlides: data.slides, adSetSlides: data.adSetSlides ?? [], tableHeaderLabels: data.tableHeaderLabels, metaContent: data.metaContent }),
    agencyName: extras.agencyName ?? null,
    reportBranding: extras.reportBranding,
    generatedAt: now.toISOString(),
    visibility: {
      cover: true,
      overview: (data.monthlyCharts?.length ?? 0) > 0,
      combinedTotal: data.comparisonRows.length > 0,
      metricGuide: true,
      campaigns: Object.fromEntries(campaigns.map((c) => [c.campaignName, true])),
      adSets: {},
    },
    publishedAt: null,
  };
}

/** Recover charts for previously generated monthly reports whose archive retained them. */
export function restoreHistoricalShareCharts<T extends ShareReportData & { _renderArchive?: unknown }>(share: T): T {
  if (share.reportType !== "HISTORICAL" || share.historicalCharts !== undefined) return share;
  const data = (share._renderArchive as { historicalData?: HistoricalReportData } | undefined)?.historicalData;
  if (!data?.monthlyCharts?.length) return share;
  return { ...share, historicalCharts: data.monthlyCharts.map(item => projectChartSlideToShareChart(item.chart, data.currencySymbol ?? "$")), visibility: { ...(share.visibility ?? defaultShareVisibility(share)), overview: true } };
}
