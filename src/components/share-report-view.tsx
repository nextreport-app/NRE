import { reportThemeFromData } from "@/lib/report-theme";
import {ReportDownloadLink} from "@/components/report-download-link";
import {MetaContentReportView} from "@/components/meta-content-report-view";
import { formatClientTimestamp, formatStoredDateText } from "@/lib/client-date-format";
import { dailyClientCopy } from "@/lib/nre/daily-client-copy";
import { dailyMainTablePages } from "@/lib/nre/daily-report-presentation";
import { paginateDayBreakdownRows } from "@/lib/nre/day-breakdown-report-data";
import { dailySummaryMetrics } from "@/lib/nre/daily-summary-metrics";
import {
  buildCombinedTotalTableGrid,
  redundantImpressionColumns,
  buildHistoricalComparisonTableGrid,
  shouldUseStackedCombinedTotalLayout,
} from "@/lib/nre/report-data";
import { projectDailyGrid } from "@/lib/nre/daily-metric-selection";
import { buildGoogleCombinedTotalTableGrid } from "@/lib/nre/google-combined-total";
import type { ShareReportData, ShareCampaignData, ShareAdSetData, ShareChartData } from "@/lib/nre/share-report";
import { applyShareVisibility } from "@/lib/nre/share-report";
import {
  preparedByCoverLine,
  reportBrandingFromShareJson,
  resolveShareBrandingDisplay,
} from "@/lib/report-branding";
import { ShareReportBrandingHeader } from "@/components/share-report-branding-header";
import { formatGroupedDonutLegendValue, visualResultBarRightLabel } from "@/lib/nre/visual-chart-slide";
import { metricDefinition } from "@/lib/pptx/legend-slide";
import { resultBarLayout } from "@/lib/pptx/chart-slide-layout";
import type { DeliveryStatusIndicator } from "@/lib/nre/delivery-status";
import type { DynamicMetricValue } from "@/lib/nre/dynamic-metrics";
import { resolveMetricIconId, type MetricIconId } from "@/lib/pptx/metric-icons";
import {
  isWeeklyShareReportType,
  reportingWeekLabel,
} from "@/lib/nre/weekly-report-labels";

/**
 * The public share page's full presentational tree (app/r/[token]/page.tsx)
 * — a faithful, all-CSS HTML replica of every slide in the generated PPTX
 * (Round J), built from Report.summaryJson alone (lib/nre/share-report.ts)
 * with no further data fetching. Pulled into its own module so it can be
 * rendered from a fixture — no DB, no Next.js request context — for the
 * empirical visual check this session's "run tsc/eslint/vitest/build, then
 * look at the real thing" pattern otherwise couldn't reach for a page whose
 * only real caller needs a live Postgres connection.
 */

export function reportTypeLabel(data: ShareReportData): string {
  if(data.metaContent?.title)return data.metaContent.title;
  if (data.reportType === "HISTORICAL") return "Multi-Month Performance Report";
  if (data.reportType === "DAY_BREAKDOWN") return "Day-by-Day Table Report";
  if (data.reportType === "DAILY") return "Single-Day Performance Report";
  if (data.reportType === "MONTHLY") return "Monthly Performance Report";
  return "Weekly Performance Report";
}

/** Reuses the same category resolution the PPT metric cards use (metric-icons.ts) — its 7 categories map 1:1 onto public/metric-icons/*.png, except "cost" (a per-unit currency metric like COST PER LEAD), which has no cost.png and instead shares the cost-per-result.png art. */
const ICON_FILE_BY_CATEGORY: Record<MetricIconId, string> = {
  spend: "spend",
  reach: "reach",
  impressions: "impressions",
  results: "results",
  ctr: "ctr",
  cpc: "cpc",
  cost: "cost-per-result",
};

function metricIconFile(metric: DynamicMetricValue,iconId?:MetricIconId): string {
  return ICON_FILE_BY_CATEGORY[iconId??resolveMetricIconId(metric)];
}

/** Share-page-only Metric Guide copy — more specific than the PPT legend's own dictionary explanations (lib/nre/meta-dictionary.ts / google-dictionary.ts), which stay untouched since they're shared with the actual deck. Keyed by the same uppercase term the guide already displays (ShareReportData["metricGuide"][number]["term"]). */
const META_METRIC_EXPLANATIONS: Record<string, string> = {
  "QUOTE REQUEST SUBMITTED": "Number of quote requests submitted through your ads",
  "WEBSITE LEADS": "Number of leads submitted through your website landing page",
  "META FORM LEADS": "Number of leads submitted through Meta instant forms",
  PURCHASES: "Number of purchases completed through your ads",
  "INITIATE CHECKOUT": "Number of times people began the checkout process",
  "ADD TO CART": "Number of times people added items to their cart",
  "LINK CLICKS": "Number of clicks on links within your ads",
  "LANDING PAGE VIEWS": "Number of times people landed on your website after clicking",
  THRUPLAYS: "Number of times your video was watched to completion or 15 seconds",
  "VIDEO VIEWS": "Number of times your video was watched",
  REACH: "Number of unique people who saw your ad at least once",
  IMPRESSIONS: "Total number of times your ads were displayed",
  "CTR (ALL)": "Percentage of people who clicked after seeing your ad",
  "CPC (ALL)": "Average cost for each click on your ad",
  CPM: "Average cost per 1,000 impressions",
  FREQUENCY: "Average number of times each person saw your ad",
  "MESSAGING CONVERSATIONS": "Number of conversations started through your ads",
  "APP INSTALLS": "Number of times your app was installed through your ads",
  ROAS: "Return on ad spend — revenue generated for every dollar spent on ads",
};

const GOOGLE_METRIC_EXPLANATIONS: Record<string, string> = {
  COST: "Total amount spent on ads during this period",
  CLICKS: "Total number of clicks on your ad",
  IMPRESSIONS: "Total number of times your ad was displayed",
  CTR: "Percentage of people who clicked after seeing your ad",
  "AVG. CPC": "Average cost per click",
  CONVERSIONS: "Number of desired actions completed after seeing your ad",
  "COST PER CONVERSION": "Average spend for each conversion",
  "COST PER CONV.": "Average spend for each conversion",
  "CONV. VALUE": "Total conversion value attributed to your ads",
  "VIEWABLE IMPR.": "Number of impressions that were viewable on screen",
  "VIEWABLE RATE": "Percentage of measurable impressions that were viewable",
  "VIDEO VIEWS": "Number of times your video ad was watched",
  "AVG. CPV": "Average cost per video view",
  ROAS: "Return on ad spend — revenue generated for every dollar spent on ads",
  ENGAGEMENTS: "Total interactions with your ad (clicks, swipes, and other actions)",
  "ENGAGEMENT RATE": "Percentage of impressions that resulted in an engagement",
};

const TIKTOK_METRIC_EXPLANATIONS: Record<string, string> = {
  ...META_METRIC_EXPLANATIONS,
  "COMPLETE PAYMENT": "Number of completed purchases attributed to your TikTok ads",
  "TOTAL PURCHASE VALUE": "Total purchase value attributed to your TikTok ads",
  "COST PER COMPLETE PAYMENT": "Average cost for each completed purchase",
  "VIDEO VIEWS": "Number of times your TikTok video was watched",
  "2-SECOND VIDEO VIEWS": "Number of times your video was watched for at least 2 seconds",
  "6-SECOND VIDEO VIEWS": "Number of times your video was watched for at least 6 seconds",
  "AVERAGE WATCH TIME": "Average time people spent watching your video ad",
  "PROFILE VISITS": "Number of visits to your TikTok profile from your ads",
  "FOLLOWS": "Number of new followers gained from your ads",
  REACH: "Number of unique people who saw your TikTok ad at least once",
};

function metricExplanationsForPlatform(platform: ShareReportData["platform"]): Record<string, string> {
  if (platform === "GOOGLE") return GOOGLE_METRIC_EXPLANATIONS;
  if (platform === "TIKTOK") return TIKTOK_METRIC_EXPLANATIONS;
  return META_METRIC_EXPLANATIONS;
}

/**
 * Fix 6 — the generic fallback for any metric term not given its own
 * specific copy above. "Cost per X" terms get "Average cost to achieve
 * each X through your ads" (never "Cost per X generated by your campaign",
 * which reads oddly for a cost metric — nothing is "generated"); every
 * other term gets "X delivered through your ads".
 */
function getExplanation(label: string, platform: ShareReportData["platform"]): string {
  const known = metricExplanationsForPlatform(platform)[label];
  if (known) return known;
  const titleCased = label.charAt(0) + label.slice(1).toLowerCase();
  if (label.startsWith("COST PER ")) {
    return `Average cost to achieve each ${label.slice("COST PER ".length).toLowerCase()} through your ads`;
  }
  return `${titleCased} delivered through your ads`;
}

function StatusBadge({ status }: { status: DeliveryStatusIndicator }) {
  if (!status) return null;
  return (
    <span className="shrink-0 rounded-full border border-accent-orange/40 bg-accent-orange/15 px-2.5 py-0.5 text-[14px] font-semibold uppercase tracking-wide text-accent-orange">
      {status}
    </span>
  );
}

export function MetricGrid({ metrics, assetBaseUrl = "", reachEstimated = false, comparisons, iconIds }: { metrics: DynamicMetricValue[]; assetBaseUrl?: string; reachEstimated?: boolean; comparisons?:Record<string,{previous:string;change:string}>;iconIds?:Record<string,MetricIconId> }) {
  if (metrics.length === 0) return null;
  const iconPrefix = assetBaseUrl.replace(/\/$/, "");
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {metrics.map((m, i) => (
        <div key={`${m.key}-${i}`} className="min-w-0 rounded-lg border border-navy-border bg-navy-panel px-3 py-4 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`${iconPrefix}/metric-icons/${metricIconFile(m,iconIds?.[m.key])}.png`}
            alt=""
            width={20}
            height={20}
            className="mx-auto mb-2 opacity-90"
          />
          <p className="grid min-h-9 min-w-0 place-items-center break-words text-[13px] font-semibold uppercase leading-snug tracking-wide text-accent-orange [overflow-wrap:anywhere] sm:text-[14px]" style={{ letterSpacing: "0.5px" }}>
            <span className="min-w-0 max-w-full">{reachEstimated && m.key === "reach" ? "REACH (EST.)" : m.label}</span>
          </p>
          <p className="mt-1 break-words text-[22px] font-bold text-ink [overflow-wrap:anywhere] sm:text-[28px]">{m.value}</p>
          {comparisons?.[m.key] && <div className="mt-3 border-t border-navy-border pt-3 text-[12px] leading-relaxed text-ink-muted"><p>Previous {comparisons[m.key].previous}</p><p className="mt-1 font-semibold text-ink">{comparisons[m.key].change}</p></div>}
        </div>
      ))}
    </div>
  );
}

function DateAndFrequency({ dateRange, adFrequency }: { dateRange: string; adFrequency: string }) {
  return (
    <div className="mt-1 text-[16px] text-ink-muted">
      {dateRange}
      {adFrequency && ` · ${adFrequency}`}
    </div>
  );
}

/** Fix 6 (round K) — secondary, muted, uppercase report-type line above the campaign/ad-set name, matching the PPT's own now-secondary "YOUR WEEKLY/MONTHLY PERFORMANCE REPORT" heading. */
function CardReportTypeLabel({ label }: { label: string }) {
  return (
    <div
      className="text-[14px] font-semibold text-ink-muted"
      style={{ letterSpacing: "1px", textTransform: "uppercase", marginBottom: "6px" }}
    >
      {label}
    </div>
  );
}

function AiCopyBlock({ heading, text }: { heading: string; text: string }) {
  if (!text) return null;
  return (
    <div className="mt-4">
      <h3 className="text-[14px] font-bold uppercase tracking-wide text-accent-orange">{heading}</h3>
      <p className="mt-1.5 text-[17px] leading-[1.6] text-ink">{text}</p>
    </div>
  );
}

export function SlideCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border border-navy-border bg-navy p-4 shadow-[0_8px_28px_rgba(0,0,0,0.18)] sm:p-6 md:p-8" style={{ backgroundImage: "radial-gradient(ellipse at top left, rgba(96,165,250,0.055), transparent 60%)", borderTopColor: "rgba(148,163,184,0.3)" }}>
      {children}
    </div>
  );
}

/**
 * Fix 6 (round K) — heading hierarchy: the campaign name is now the most
 * prominent text on the card (matching the PPT's own campaign/ad-set slide
 * hierarchy), with the report type ("Weekly/Monthly Performance Report")
 * demoted to a small muted line above it, and the "(Campaign)" type label
 * riding the same line as the name in its own smaller amber run.
 */
function CampaignCard({
  campaign,
  reportType,
  assetBaseUrl = "",
}: {
  campaign: ShareCampaignData;
  reportType: string;
  assetBaseUrl?: string;
}) {
  return (
    <SlideCard>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 overflow-hidden">
          <CardReportTypeLabel label={campaign.slideReportTypeLabel ?? reportType} />
          <h2 className="box-border max-w-full break-words text-[22px] font-bold leading-snug text-ink [overflow-wrap:anywhere] sm:text-[28px]">
            {campaign.campaignName}
            <span className="text-accent-orange" style={{ fontSize: "14px", fontWeight: 400 }}>
              {" "}
              (Campaign)
            </span>
          </h2>
        </div>
        <StatusBadge status={campaign.statusIndicator} />
      </div>
      <DateAndFrequency dateRange={campaign.dateRange} adFrequency={campaign.adFrequency} />

      <div className="mt-5">
        <MetricGrid metrics={campaign.metrics} assetBaseUrl={assetBaseUrl} reachEstimated={campaign.reachEstimated} />
        {campaign.reachEstimated && <p className="mt-2 text-sm text-ink-muted">Reach estimated from daily data.</p>}
      </div>

      <AiCopyBlock heading="Campaign Summary" text={campaign.aiSummary} />
      <AiCopyBlock heading="Key Insights & Updates" text={campaign.aiInsights} />
    </SlideCard>
  );
}

/** Ad-set slides lead with the AD SET name (not the campaign name) as the prominent heading, matching the PPT's own heading logic — the campaign name becomes secondary context underneath. Falls back to the bare campaign name (no colored type label, no secondary line) when there's no real ad-set name to label as one, same fallback the PPT uses. */
function AdSetCard({
  adSet,
  platform,
  reportType,
  assetBaseUrl = "",
}: {
  adSet: ShareAdSetData;
  platform: ShareReportData["platform"];
  reportType: string;
  assetBaseUrl?: string;
}) {
  const adSetLabel = platform === "GOOGLE" ? " (Ad Group)" : " (Ad Set)";
  const hasAdSetName = adSet.adSetName.length > 0;
  const primaryName = hasAdSetName ? adSet.adSetName : adSet.campaignName;
  return (
    <SlideCard>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 overflow-hidden">
          <CardReportTypeLabel label={reportType} />
          <h2 className="box-border max-w-full break-words text-[22px] font-bold leading-snug text-ink [overflow-wrap:anywhere] sm:text-[28px]">
            {primaryName}
            {hasAdSetName && (
              <span style={{ color: "#63b3ed", fontSize: "14px", fontWeight: 400 }}>{adSetLabel}</span>
            )}
          </h2>
          {hasAdSetName && (
            <p className="mt-0.5 break-words text-[17px] text-ink-muted [overflow-wrap:anywhere]">{adSet.campaignName}</p>
          )}
        </div>
        <StatusBadge status={adSet.statusIndicator} />
      </div>
      <DateAndFrequency dateRange={adSet.dateRange} adFrequency={adSet.adFrequency} />

      <div className="mt-5">
        <MetricGrid metrics={adSet.metrics} assetBaseUrl={assetBaseUrl} reachEstimated={adSet.reachEstimated} />
        {adSet.reachEstimated && <p className="mt-2 text-sm text-ink-muted">Reach estimated from daily data.</p>}
      </div>

      <AiCopyBlock heading={platform === "GOOGLE" ? "Ad Group Summary" : "Ad Set Summary"} text={adSet.aiSummary} />
      <AiCopyBlock heading="Key Insights & Updates" text={adSet.aiInsights} />
    </SlideCard>
  );
}

function VisualSpendDonut({
  segments,
  centerLabel,
}: {
  segments: { name: string; color: string; percentage: number; spendLabel: string }[];
  centerLabel: string;
}) {
  const gradient = segments.reduce<{ stops: string[]; end: number }>((acc, seg) => ({
    end: acc.end + seg.percentage,
    stops: [...acc.stops, `#${seg.color} ${acc.end}% ${acc.end + seg.percentage}%`],
  }), { stops: [], end: 0 }).stops.join(", ");
  return (
    <div className="flex w-full flex-col items-center">
      <div
        className="relative flex h-[188px] w-[188px] items-center justify-center rounded-full"
        style={{ background: `conic-gradient(${gradient})` }}
      >
        <div
          className="flex h-[122px] w-[122px] items-center justify-center rounded-full text-center text-[18px] font-bold text-ink"
          style={{ backgroundColor: "var(--color-navy)" }}
        >
          <div><span className="block">{centerLabel}</span><span className="mt-1 block text-[9px] font-medium tracking-wide text-[#94a3b8]">TOTAL SPEND</span></div>
        </div>
      </div>
      <ul className="mt-5 w-full space-y-3 text-left text-[13px] text-[#adb3c0]">
        {segments.map((seg, i) => (
          <li key={`${i}-${seg.name}-${seg.spendLabel}`} className="flex items-start gap-2 leading-relaxed">
            <span className="mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: `#${seg.color}` }} aria-hidden="true" />
            <span className="min-w-0"><strong className="font-semibold text-[#eff0f5]">{seg.name} - </strong><span className="tabular-nums">{formatGroupedDonutLegendValue(seg)}</span></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function VisualResultBar({
  rank,
  name,
  color,
  statLine,
  valueLabel,
  fullName,
  barPct,
  resultsSharePct,
  compact = false,
  barHeight,
}: {
  rank: number;
  name: string;
  color: string;
  statLine: string;
  valueLabel?: string;
  fullName?: string;
  barPct: number;
  resultsSharePct: number | null;
  compact?: boolean;
  barHeight: number;
}) {
  const widthPct = Math.max(0, Math.min(100, barPct));
  const rightLabel = visualResultBarRightLabel({ barPct, resultsSharePct, valueLabel });
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <p
          className={`min-w-0 flex-1 break-words font-medium leading-snug text-white sm:truncate sm:whitespace-nowrap ${compact ? "text-[16px]" : "text-[17px]"}`}
          title={`${rank}. ${fullName ?? name}`}
        >
          <span className="mr-1 text-[#94a3b8]">{rank}.</span>
          {name}
        </p>
        {rightLabel ? (
          <p className={`shrink-0 font-medium tabular-nums text-white ${compact ? "text-[16px]" : "text-[17px]"}`}>
            {rightLabel}
          </p>
        ) : null}
      </div>
      <div
        className="relative mt-2 w-full overflow-hidden rounded-full bg-[#383e4c]"
        style={{ height: barHeight }}
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ width: `${widthPct}%`, backgroundColor: `#${color}` }}
        />
      </div>
      <p className={`mt-1.5 leading-snug text-[#cbd5e1] ${compact ? "text-[14px]" : "text-[16px]"}`}>{statLine}</p>
    </div>
  );
}

/** Browser chart slide — single-panel performance leaderboard (matches editable PPT slide). */
export function ShareMtdOverviewSlide({ chart }: { chart: ShareChartData }) {
  const model = chart.visualSlide;
  if (!model) return null;

  const barCount = model.resultBars.length;
  const barLayout = resultBarLayout(barCount);
  const compactBars = barCount >= 4;
  const barGapClass = barCount >= 5 ? "space-y-2.5" : barCount >= 4 ? "space-y-3.5" : "space-y-5";
  const panelSubheading = model.panelSubheading?.replace(/Bars show spend \(different goals\)/g, "").replace(/ · $/, "").trim();
  const splitPanel = model.useSplitPanel && model.groupedDonut != null && model.groupedDonut.length > 0;

  return (
    <SlideCard>
      <div className="flex flex-col">
        <h2 className="break-words text-center text-[22px] font-bold leading-tight text-[#94a3b8] sm:text-[28px]">
          {model.title}
        </h2>

        <div
          className="mt-5 flex flex-col justify-center rounded-lg border border-navy-border p-4 sm:p-5"
          style={{ backgroundColor: "var(--color-navy)" }}
        >
          {splitPanel ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.15fr)_auto_minmax(0,1.2fr)] lg:items-stretch">
              <div className="flex min-w-0 flex-col">
                <p className="text-[16px] font-bold uppercase tracking-wide text-[#adb3c0]">{model.leftHeading}</p>
                <div className="mt-5 flex justify-center">
                  <VisualSpendDonut segments={model.groupedDonut!} centerLabel={model.groupedDonutCenterLabel} />
                </div>
              </div>
              <div className="hidden w-px self-stretch bg-[#383e4c] lg:block" aria-hidden="true" />
              <div className="flex min-w-0 flex-col">
                <p className="text-[16px] font-bold uppercase tracking-wide text-[#adb3c0]">{model.rightHeading}</p>
                {panelSubheading ? <p className="mt-1 text-[12px] leading-snug text-[#94a3b8]">{panelSubheading}</p> : null}
                <div className={`mt-5 flex flex-1 flex-col justify-center ${barGapClass}`}>
                  {model.resultBars.map((bar) => (
                    <VisualResultBar
                      key={`${bar.rank}-${bar.name}`}
                      rank={bar.rank}
                      name={bar.name}
                      color={bar.color}
                      statLine={bar.statLine}
                      valueLabel={bar.valueLabel}
                      fullName={bar.fullName}
                      barPct={bar.barPct}
                      resultsSharePct={bar.resultsSharePct}
                      barHeight={barLayout.barH}
                      compact={compactBars || barLayout.rowH < 72}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              <p className="text-[16px] font-bold uppercase tracking-wide text-[#94a3b8]">{model.panelHeading}</p>
              {panelSubheading ? (
                <p className="mt-1 text-[13px] leading-snug text-[#64748b] sm:text-[14px]">{panelSubheading}</p>
              ) : null}
              <div className={`mt-3 ${barGapClass}`}>
                {model.resultBars.map((bar) => (
                  <VisualResultBar
                    key={`${bar.rank}-${bar.name}`}
                    rank={bar.rank}
                    name={bar.name}
                    color={bar.color}
                    statLine={bar.statLine}
                    valueLabel={bar.valueLabel}
                    fullName={bar.fullName}
                    barPct={bar.barPct}
                    resultsSharePct={bar.resultsSharePct}
                    barHeight={barLayout.barH}
                      compact={compactBars || barLayout.rowH < 72}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        <p className="mt-5 text-center text-[16px] text-[#94a3b8]">{model.summaryLine}</p>
      </div>
    </SlideCard>
  );
}

/**
 * Reproduces the exact PPT Combined Total slide's row-hiding rules
 * (pptx/fill-tags.ts's buildTableSlideXml) so this table only ever shows
 * the same rows the client would see in the deck: the Period row is
 * dropped for a Monthly report or when there's no Previous Month Data, and
 * the MTD row is additionally dropped when it would duplicate the Period
 * row's own month.
 */
function CombinedTotalTable({ data, compact = false }: { data: ShareReportData; compact?: boolean }) {
  const isHistoricalMultiMonth =
    (data.reportType === "HISTORICAL" || data.reportType === "DAY_BREAKDOWN") &&
    (data.historicalComparisonRows?.length ?? 0) > 0;

  const hidePeriodRow =
    isHistoricalMultiMonth ||
    data.reportType === "MONTHLY" ||
    data.reportType === "HISTORICAL" ||
    data.reportType === "DAY_BREAKDOWN" ||
    !data.periodRow.hasData;
  const hideMtdRow = !hidePeriodRow && data.periodRow.sameMonthAsCurrentMTD;
  const tableOptions = { showMtdRow: !hideMtdRow, showPeriodRow: !hidePeriodRow };

  const displayPeriodRow = data.reportType === "WEEKLY" && !hidePeriodRow
    ? {...data.periodRow, monthLabel: `Previous month\n${data.periodRow.monthLabel}`}
    : data.periodRow;

  const rawGrid = isHistoricalMultiMonth
    ? buildHistoricalComparisonTableGrid(data.historicalComparisonRows!, data.tableHeaderLabels)
    : data.platform === "GOOGLE"
      ? buildGoogleCombinedTotalTableGrid(displayPeriodRow, data.mtdRow, data.tableHeaderLabels, tableOptions)
      : buildCombinedTotalTableGrid(displayPeriodRow, data.mtdRow, data.tableHeaderLabels, tableOptions);

  const grid = data.reportType === "DAY_BREAKDOWN" ? projectDailyGrid(rawGrid, data.tableHeaderLabels.resultColumns, data.dailyExcludedMetricKeys) : rawGrid;
  if (data.reportType === "DAILY") grid[0][0] = "Date";

  const stacked = !isHistoricalMultiMonth && shouldUseStackedCombinedTotalLayout(data.tableHeaderLabels.resultColumns.length);

  if (stacked) {
    const staticRowCount = 1 + (hideMtdRow ? 0 : 1) + (hidePeriodRow ? 0 : 1);
    const staticHeader = grid[0]!;
    const staticBody = grid.slice(1, staticRowCount);
    const objectiveHeader = grid[staticRowCount];
    const objectiveRows = grid.slice(staticRowCount + 1);

    return (
      <div className={compact ? "print-combined-table space-y-4" : "space-y-4"}>
        <div className={compact ? "overflow-x-auto rounded-lg border border-navy-border" : "overflow-x-auto rounded-lg border border-navy-border"}>
          <table
            className={
              compact
                ? "w-full border-collapse text-left text-[12px]"
                : "w-full min-w-[640px] border-collapse text-left text-[16px]"
            }
          >
            <thead>
              <tr className="bg-navy-border">
                {staticHeader.map((h, i) => (
                  <th
                    key={i}
                    className={
                      compact
                        ? "px-1.5 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink"
                        : "whitespace-nowrap px-4 py-3 text-[14px] font-semibold uppercase tracking-wide text-ink"
                    }
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {staticBody.map((cells, ri) => (
                <tr
                  key={ri}
                  className={
                    ri === staticBody.length - 1 && !hidePeriodRow && !hideMtdRow ? "bg-navy-panel" : "bg-navy"
                  }
                >
                  {cells.map((cell, ci) => (
                    <td
                      key={ci}
                      className={
                        (compact
                          ? "px-1.5 py-2 text-[12px] text-ink "
                          : "whitespace-nowrap px-4 py-3 text-[16px] text-ink ") +
                        (ci === 0 ? "text-left font-semibold" : "text-center")
                      }
                    >
                      {ci === 0 ? cell.split("\n").map((line, index) => <span className="block" key={index}>{line}</span>) : cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {objectiveHeader && objectiveRows.length > 0 ? (
          <div className={compact ? "overflow-x-auto rounded-lg border border-navy-border" : "overflow-x-auto rounded-lg border border-navy-border"}>
            <table
              className={
                compact
                  ? "w-full border-collapse text-left text-[12px]"
                  : "w-full min-w-[480px] border-collapse text-left text-[16px]"
              }
            >
              <thead>
                <tr className="bg-navy-border">
                  {objectiveHeader.filter(Boolean).map((h, i) => (
                    <th
                      key={i}
                      className={
                        compact
                          ? "px-1.5 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink"
                          : "whitespace-nowrap px-4 py-3 text-[14px] font-semibold uppercase tracking-wide text-ink"
                      }
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {objectiveRows.map((cells, ri) => (
                  <tr key={ri} className="bg-navy">
                    {cells
                      .slice(0, objectiveHeader.filter(Boolean).length)
                      .map((cell, ci) => (
                        <td
                          key={ci}
                          className={
                            (compact
                              ? "px-1.5 py-2 text-[12px] text-ink "
                              : "whitespace-nowrap px-4 py-3 text-[16px] text-ink ") +
                            (ci === 0 ? "text-left font-semibold" : "text-center")
                          }
                        >
                          {cell}
                        </td>
                      ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    );
  }

  const bodyRows: { cells: string[]; isPeriod: boolean }[] = isHistoricalMultiMonth
    ? grid.slice(1).map((cells) => ({ cells, isPeriod: false }))
    : (() => {
        const [, mtdRow, periodRow] = grid;
        return [
          ...(hideMtdRow ? [] : [{ cells: mtdRow, isPeriod: false }]),
          ...(hidePeriodRow ? [] : [{ cells: periodRow, isPeriod: true }]),
        ];
      })();

  if (bodyRows.length === 0) return null;

  const headerRow = grid[0];
  const hidden = redundantImpressionColumns(headerRow, bodyRows.map(row => row.cells));

  return (
    <div className={compact ? "print-combined-table overflow-x-auto rounded-lg border border-navy-border" : "overflow-x-auto rounded-lg border border-navy-border"}>
      <table
        className={
          compact
            ? "w-full border-collapse text-left text-[12px]"
            : "w-full min-w-[640px] border-collapse text-left text-[16px]"
        }
      >
        <thead>
          <tr className="bg-navy-border">
            {headerRow.map((h, i) => hidden.includes(i) ? null : (
              <th
                key={i}
                className={
                  compact
                    ? "px-1.5 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink"
                    : "whitespace-nowrap px-4 py-3 text-[14px] font-semibold uppercase tracking-wide text-ink"
                }
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bodyRows.map((row, ri) => (
            <tr key={ri} className={row.isPeriod ? "bg-navy-panel" : "bg-navy"}>
              {row.cells.map((cell, ci) => hidden.includes(ci) ? null : (
                <td
                  key={ci}
                  className={
                    (compact
                      ? "px-1.5 py-2 text-[12px] text-ink "
                      : "whitespace-nowrap px-4 py-3 text-[16px] text-ink ") +
                    (ci === 0 ? "text-left font-semibold" : "text-center")
                  }
                >
                  {ci === 0 ? cell.split("\n").map((line, index) => <span className="block" key={index}>{line}</span>) : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MetricGuideSection({
  metricGuide,
  platform,
}: {
  metricGuide: ShareReportData["metricGuide"];
  platform: ShareReportData["platform"];
}) {
  if (metricGuide.length === 0) return null;
  return (
    <SlideCard>
      <h2 className="text-[22px] font-bold text-ink sm:text-[28px]">Metric Abbreviation Guide</h2>
      <div className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
        {metricGuide.map((entry, i) => (
          <div key={`${entry.term}-${i}`} className="min-w-0 overflow-hidden">
            <p className="line-clamp-2 break-words text-[15px] font-bold uppercase tracking-wide text-accent-orange">
              {entry.term}
            </p>
            <p className="mt-1 line-clamp-4 break-words text-[15px] leading-[1.5] text-ink-muted">
              {platform === "META" ? metricDefinition(entry.term, entry.explanation || getExplanation(entry.term, platform)) : getExplanation(entry.term, platform)}
            </p>
          </div>
        ))}
      </div>
    </SlideCard>
  );
}

export function ShareReportView({
  data,
  clientCurrency, clientTimezone,
  shareToken,
  mode = "share",
  coverAsSection = mode === "preview",
  assetBaseUrl = "",
}: {
  data: ShareReportData;
  clientCurrency?: string;
  clientTimezone?: string;
  shareToken?: string;
  coverAsSection?: boolean;
  mode?: "share" | "print" | "preview";
  /** Prefix for /metric-icons on the share page (e.g. https://nextreport.net). */
  assetBaseUrl?: string;
}) {
  const CoverTitle = coverAsSection ? "h2" : "h1";
  const isPrint = mode === "print";
  const isPreview = mode === "preview";
  const slideClass = isPrint ? "print-slide mb-0" : "mb-6";
  const coverSlideClass = isPrint ? "print-slide print-cover-slide mb-0" : slideClass;
  const scopedData = data.metaContent?.includeStandard === false ? {...data,campaigns:[],adSets:[],chart:null,historicalCharts:[],historicalComparisonRows:[],visibility:{cover:true,metricGuide:true,campaigns:{},adSets:{},...data.visibility,overview:false,combinedTotal:false}} : data;
  const visibleData = applyShareVisibility(scopedData);
  const generatedDate = clientCurrency ? formatClientTimestamp(visibleData.generatedAt, clientCurrency, clientTimezone, false) : new Date(visibleData.generatedAt).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const adSets = visibleData.adSets ?? [];
  const chart = visibleData.chart ?? null;
  const metricGuide = visibleData.metricGuide ?? [];
  const showCombinedTotal = visibleData.visibility?.combinedTotal !== false;
  const dailyCopy = dailyClientCopy(visibleData.dailyPresentation?.summaryPages.flat() ?? [], visibleData.historicalComparisonRows ?? []);
  const dailyPages = visibleData.reportType === "DAY_BREAKDOWN" ? dailyMainTablePages({tableSlides: paginateDayBreakdownRows(visibleData.historicalComparisonRows ?? []), tableHeaderLabels: visibleData.tableHeaderLabels, dailyExcludedMetricKeys: visibleData.dailyExcludedMetricKeys, additionalTables: visibleData.dailyAdditionalTables}) : [];

  const showMetricGuide = visibleData.visibility?.metricGuide !== false;
  const showOverview = visibleData.visibility?.overview !== false;
  const showCover = visibleData.visibility?.cover !== false;
  const branding = reportBrandingFromShareJson(visibleData);
  const brandingDisplay = resolveShareBrandingDisplay(branding);
  const coverPreparedByLine = preparedByCoverLine(branding);

  return (
    <div
      id={isPrint ? "share-report-print" : "share-report-page"}
      data-report-theme={reportThemeFromData(data)}
      className={isPrint ? "nre-client-report bg-navy" : isPreview ? "nre-client-report" : "nre-client-report min-h-screen"}
      style={
        isPrint
          ? {
              fontFamily: "var(--font-inter), sans-serif",
              backgroundColor: "var(--color-navy)",
              backgroundImage: "radial-gradient(circle, #1e3a5f 1px, transparent 1px)",
              backgroundSize: "32px 32px",
            }
          : { fontFamily: "var(--font-inter), sans-serif", backgroundImage: "radial-gradient(circle, rgba(148,163,184,0.14) 1px, transparent 1px)", backgroundSize: "22px 22px" }
      }
    >
      {!isPrint && !isPreview ? (
        <ShareReportBrandingHeader
          brandingDisplay={brandingDisplay}
          branding={branding}
          shareToken={shareToken}
          rightSlot={
            shareToken ? (
              <ReportDownloadLink
                key={shareToken}
                href={`/api/r/${shareToken}/download`}
                ariaLabel="Download PowerPoint report"
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-[#f5b45a] bg-[#f5b45a] px-3 py-2 text-[12px] font-semibold leading-none text-[#0b1728] transition-colors hover:bg-[#e9a447] sm:min-h-0 sm:px-4 sm:py-2.5 sm:text-[14px]"
              >
                <span className="hidden min-[400px]:inline">Download</span><span>PPTX</span>
              </ReportDownloadLink>
            ) : null
          }
        />
      ) : null}

      <div className={isPrint ? "mx-auto max-w-[960px] px-6 py-4" : "mx-auto max-w-[1120px] px-3 py-4 sm:px-6 sm:py-6"}>
        {!showCover && !coverAsSection && !isPrint && (
          <h1 className="sr-only">{visibleData.accountName} · {reportTypeLabel(visibleData)}</h1>
        )}
        {/* Cover slide replica */}
        {showCover ? (
        <section className={coverSlideClass}>
          <div
            className="relative isolate mx-auto w-full overflow-hidden rounded-xl border border-navy-border bg-navy-panel px-5 py-7 shadow-[0_8px_32px_rgba(0,0,0,0.2)] sm:px-8 sm:py-8"
            style={{ backgroundImage: "radial-gradient(ellipse at top left, rgba(24,119,242,0.15), transparent 65%), radial-gradient(ellipse at bottom right, rgba(251,176,64,0.08), transparent 60%)" }}
          >
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-[0.12]" style={{ backgroundImage: "linear-gradient(rgba(148,163,184,0.25) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.25) 1px, transparent 1px)", backgroundSize: "40px 40px" }} />
            <div className="flex min-h-0 flex-col items-center justify-center px-1 text-center">
              <div
                className="inline-flex max-w-full items-center gap-2 rounded-full"
                style={{ backgroundColor: "var(--color-navy-panel)", border: "1px solid var(--color-navy-border)", padding: "3px 10px" }}
              >
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full sm:h-2 sm:w-2"
                  style={{
                    backgroundColor:
                      visibleData.platform === "GOOGLE"
                        ? "#4285F4"
                        : visibleData.platform === "TIKTOK"
                          ? "#FE2C55"
                          : "#1877F2",
                  }}
                />
                <span className="text-[11px] font-semibold uppercase text-[#94a3b8] sm:text-[13px]" style={{ letterSpacing: "0.08em" }}>
                  {visibleData.platform === "GOOGLE"
                    ? "GOOGLE ADS"
                    : visibleData.platform === "TIKTOK"
                      ? "TIKTOK ADS"
                      : "META ADS"}
                </span>
              </div>
              <CoverTitle
                className={`mt-3 max-w-full break-words font-bold leading-tight text-ink [overflow-wrap:anywhere] ${
                  isPrint ? "text-[28px]" : "text-[22px] sm:text-[30px] md:text-[34px]"
                }`}
              >
                {visibleData.accountName}
              </CoverTitle>
              <p className="mt-1.5 text-[13px] tracking-wide text-ink-muted sm:mt-2 sm:text-[16px]">
                {reportTypeLabel(visibleData).toUpperCase()}
              </p>
              {isWeeklyShareReportType(visibleData.reportType) && !visibleData.metaContent?.title && visibleData.metaContent?.includeStandard === false && (
                <p className="mt-2 max-w-xl px-1 text-[12px] leading-snug text-ink-muted sm:text-[14px]">
                  Audience and creative sections for the reporting period below.
                </p>
              )}
              <p className="mt-1 text-[13px] text-ink-muted sm:mt-1.5 sm:text-[16px]">
                {isWeeklyShareReportType(visibleData.reportType)
                  ? reportingWeekLabel(visibleData.cover.dateRange)
                  : visibleData.cover.dateRange}
              </p>
              <div className="my-3 h-px w-16 bg-navy-border sm:my-4 sm:w-24" />
              {visibleData.cover.budgetSummary?.trim() ? (
                <p className="mt-2 max-w-2xl break-words px-1 text-[13px] leading-relaxed text-ink-muted [overflow-wrap:anywhere] sm:text-[14px]">
                  {visibleData.cover.budgetSummary}
                </p>
              ) : null}
              {coverPreparedByLine ? (
                <p className="mt-3 max-w-full break-words px-1 text-[12px] text-ink-muted sm:mt-4 sm:text-[14px]">
                  {coverPreparedByLine}
                </p>
              ) : null}
            </div>
          </div>
          {visibleData.isPaused && visibleData.pausedMessage && (
            <p className="mx-auto mt-4 max-w-2xl rounded-md border border-navy-border bg-navy-panel px-4 py-3 text-center text-[16px] text-ink-muted">
              {visibleData.pausedMessage}
            </p>
          )}
        </section>
        ) : null}

        {visibleData.campaigns.map((c) => (
          <section key={`campaign-${c.campaignName}`} className={slideClass}>
            <CampaignCard campaign={c} reportType={reportTypeLabel(visibleData)} assetBaseUrl={assetBaseUrl} />
          </section>
        ))}

        {adSets.map((a, i) => (
          <section key={`adset-${a.campaignName}-${a.adSetName}-${i}`} className={slideClass}>
            <AdSetCard adSet={a} platform={visibleData.platform} reportType={reportTypeLabel(visibleData)} assetBaseUrl={assetBaseUrl} />
          </section>
        ))}

        {showOverview && chart && chart.donutSegments && (
          <section className={slideClass}>
            <ShareMtdOverviewSlide chart={chart} />
          </section>
        )}

        {showOverview && visibleData.historicalCharts?.map((monthlyChart, index) => (
          <section key={`monthly-chart-${index}`} className={slideClass}>
            <ShareMtdOverviewSlide chart={monthlyChart} />
          </section>
        ))}

        {showCombinedTotal && visibleData.dailyPresentation?.summaryPages.map((metrics, index) => <section key={`daily-summary-${index}`} className={slideClass}><SlideCard>
          <CardReportTypeLabel label={`Selected period totals${visibleData.dailyPresentation!.summaryPages.length > 1 ? ` · ${index + 1} of ${visibleData.dailyPresentation!.summaryPages.length}` : ""}`} />
          <h2 className="text-[22px] font-bold text-ink sm:text-[28px]">Selected campaigns · {visibleData.accountName}</h2>
          <DateAndFrequency dateRange={formatStoredDateText(visibleData.fileDateRange, clientCurrency)} adFrequency="" />
          <div className="mt-5"><MetricGrid metrics={dailySummaryMetrics(metrics)} assetBaseUrl={assetBaseUrl} /></div>
          <AiCopyBlock heading="Campaign Summary" text={dailyCopy.summary} />
          <AiCopyBlock heading="Key Insights & Updates" text={dailyCopy.insights} />
        </SlideCard></section>)}

        {showCombinedTotal && visibleData.reportType === "DAY_BREAKDOWN" && dailyPages.map((page, index) => <section key={`daily-table-${index}`} className={slideClass}><SlideCard>
          <h2 className="mb-4 text-[22px] font-bold text-ink">Daily Performance Overview · {index + 1} of {dailyPages.length}{page.columnPages > 1 ? ` · Metrics ${page.columnPage}/${page.columnPages}` : ""}</h2>
          <div className="overflow-x-auto"><table className="w-full text-sm text-ink"><thead><tr>{page.grid[0].map((label, column) => <th key={column} className="p-3 text-left">{label}</th>)}</tr></thead><tbody>{page.grid.slice(1).map((row, rowIndex) => <tr key={rowIndex}>{row.map((value, column) => <td key={column} className="border-t border-ink/10 p-3">{value}</td>)}</tr>)}</tbody></table></div>
        </SlideCard></section>)}

        {showCombinedTotal && visibleData.reportType !== "DAY_BREAKDOWN" && (
          <section className={slideClass}><SlideCard>
            <h2 className="mb-4 text-[22px] font-bold text-ink sm:text-[28px]">
              {visibleData.reportType === "DAILY" ? "Single-Day Performance Totals"
                : visibleData.reportType === "HISTORICAL" ? "Multi-Month Performance Overview"
                  : "Monthly Campaign Performance Overview"}
            </h2>
            <CombinedTotalTable data={visibleData} compact={isPrint} />
            {visibleData.platform !== "GOOGLE" && <p className="mt-2 text-sm text-ink-muted">Reach can be estimated from daily data. Campaign audiences can overlap, so combined reach may be unavailable.</p>}
          </SlideCard></section>
        )}

        <MetaContentReportView content={visibleData.metaContent} slideClass={slideClass} />

        {showMetricGuide && (
        <section className={slideClass}>
          <MetricGuideSection metricGuide={metricGuide} platform={visibleData.platform} />
        </section>
        )}
      </div>

      {!isPrint && visibleData.dataImportNote ? (
        <p
          style={{
            textAlign: "center",
            padding: "0 24px 24px",
            color: "#64748b",
            fontSize: "12px",
            lineHeight: 1.5,
            maxWidth: "640px",
            margin: "0 auto",
          }}
        >
          {visibleData.dataImportNote}
        </p>
      ) : null}

      {!isPrint && !isPreview && (brandingDisplay.footerPrimary || brandingDisplay.showGeneratedDate) && (
      <footer style={{ textAlign: "center", padding: "32px 24px", borderTop: "1px solid #1e3a5f", marginTop: "40px" }}>
        {brandingDisplay.footerPrimary ? (
          <div style={{ color: "var(--color-ink-muted)", fontSize: "13px" }}>{brandingDisplay.footerPrimary}</div>
        ) : null}
        {brandingDisplay.showGeneratedDate ? (
          <div style={{ color: "var(--color-ink-muted)", fontSize: "12px", marginTop: brandingDisplay.footerPrimary ? "4px" : 0 }}>
            Generated on {generatedDate}
          </div>
        ) : null}
      </footer>
      )}
    </div>
  );
}
