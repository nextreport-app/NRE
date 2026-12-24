import { buildClientNarrativeSlide } from "./client-narrative-slide";
import {appendMetaContentSlides} from "./meta-content-slides";
import { orderSlidesBySpend } from "../nre/slide-spend-order";
import { dailyClientCopy } from "../nre/daily-client-copy";
import { dailyMainTablePages } from "../nre/daily-report-presentation";
import { buildDailySummarySlide } from "./daily-presentation-slides";
import { dailyExtraMetricGuide } from "../nre/daily-extra-metrics";
import { findMetaMetricByKey } from "../nre/meta-dictionary";
import { findGoogleMetricByKey } from "../nre/google-dictionary";
import { buildComparisonExtraSlide } from "./comparison-extra-slide";
import { comparisonSummaryPages } from "../nre/comparison-summary-pagination";
import { paginateComparisonMetrics } from "../nre/comparison-extra-metrics";
import { additionalMetricPages, buildAdditionalMetricsSlideXml } from "./additional-metrics-slide";
/**
 * Top-level PPTX render orchestrator — builds the final ordered slide list
 * (cover, campaign summaries, ad-set slides, MTD chart, period/MTD table,
 * legend) and assembles it into a downloadable .pptx Buffer.
 *
 * Slide order matches generateWeeklyReport()'s actual output order exactly:
 * Cover → ALL campaign summary slides → ALL ad-set slides (not interleaved
 * per campaign — see report-data.ts) → MTD chart → Period/MTD table →
 * Legend. The paused case replaces campaign/ad-set slides with a single
 * message slide, but still includes the last-30-days chart when that window
 * has spend (see render.ts).
 */

import type { ReportData, ComparisonReportData } from "../nre/report-data";
import type { HistoricalReportData } from "../nre/historical-report-data";
import type { DayBreakdownReportData } from "../nre/day-breakdown-report-data";
import { buildHistoricalSlideCopy } from "../nre/historical-slide-copy";
import { historicalSlideShareKey } from "../nre/share-report";
import type { WebsiteReportData } from "../nre/website-report-data";
import { DEFAULT_WEBSITE_BREAKDOWNS, normalizeBreakdowns } from "../nre/website-report-config";
import type { ShareVisibility, ShareChartData } from "../nre/share-report";
import { adSetVisibilityKey } from "../nre/share-report";
import { CHART_BG_REL_ID } from "./chart-slide-constants";
import { buildCampaignOrAdSetSlideXml, buildCoverSlideXml, buildDailyTableGridSlideXml, buildHistoricalTableSlideXml, buildPausedSlideXml, buildTableSlideXml, presentedToTopY, type AiCopy } from "./fill-tags";
import { embedImageInSlide, ensureContentTypeDefault, SLIDE_HEIGHT_EMU, type ImageAsset, type ImageFrameStyle } from "./embed-image";
import { assemblePptx, loadTemplate, type SlideToInsert, type LoadedTemplate } from "./package";
import { buildLegendSlideXml, type LegendEntry } from "./legend-slide";
import { buildComparisonCampaignSlideXml, buildComparisonCoverSlideXml, buildComparisonSummarySlideXml, COMPARISON_BG_REL_ID } from "./comparison-slides";
import {
  buildCreativeFatigueSlideXml,
  buildCreativeOverviewSlideXml,
  buildCreativeSlideRels,
  buildCreativeTopSlideXml,
  buildCreativeVideoSlideXml,
} from "./creative-slides";
import { collectLegendEntries } from "./legend-collect";
import { slideAiKey } from "./slide-keys";
import {
  buildWebsiteAudienceSlideXml,
  buildWebsiteCampaignTableSlideXml,
  buildWebsiteChannelTableSlideXml,
  buildWebsiteConversionEventsSlideXml,
  buildWebsiteConversionSlideXml,
  buildWebsiteCoverSlideXml,
  buildWebsiteDemographicsSlideXml,
  buildWebsiteDeviceTableSlideXml,
  buildWebsiteGeoTableSlideXml,
  buildWebsiteOverviewSlideXml,
  buildWebsiteSlideRels,
  buildWebsiteSourceTableSlideXml,
  buildWebsiteTechTableSlideXml,
  buildWebsiteTimeTableSlideXml,
  buildWebsiteTopPagesSlideXml,
} from "./website-slides";

export { collectLegendEntries } from "./legend-collect";
export { slideAiKey } from "./slide-keys";

// Chart slide: template background + native editable overview shapes.
function buildChartSlideRels(backgroundMediaTarget: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout2.xml"/>' +
    `<Relationship Id="${CHART_BG_REL_ID}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${backgroundMediaTarget}"/>` +
    "</Relationships>"
  );
}

// Client logo: cover slide only, LEFT-aligned directly above the
// "PRESENTED TO" label/client-name column — max 180x90px, aspect-preserved.
// A square/portrait logo naturally caps at 90x90 through the same
// "contain" fit math, no special-casing needed: scaling to fit within a
// 180-wide x 90-tall box always lands on the 90-tall edge once width <=
// height. X aligns with PRESENTED_TO/ACCOUNT_NAME's own left edge (506630
// EMU) for a clean vertical column.
//
// Anchor to the shared cover badge position. Agency credit is below the dates
// and does not move either the badge or the logo.
const CLIENT_LOGO_MAX_CX_EMU = 180 * 9525;
const CLIENT_LOGO_MAX_CY_EMU = 90 * 9525;
const CLIENT_LOGO_X_EMU = 506630;
const CLIENT_LOGO_GAP_EMU = 150000; // >= the requested 0.15in (137160 EMU) minimum gap to PRESENTED_TO

// Subtle rounded corners + a faint white outline so the logo reads as
// intentionally framed rather than a flat image pasted onto the dark
// background. ~9% corner radius is within the requested 8-10% range; a
// 1pt 80%-opaque ("20% transparent") white border is deliberately faint —
// just enough to lift the edge, not a highlighted box.
const CLIENT_LOGO_STYLE: ImageFrameStyle = {
  cornerRadiusFraction: 0.09,
  border: { widthPt: 1, colorHex: "FFFFFF", opacityPercent: 80 },
};

function clientLogoBox() {
  const bottomY = presentedToTopY() - CLIENT_LOGO_GAP_EMU;
  return {
    corner: "bottom-left" as const,
    marginXEmu: CLIENT_LOGO_X_EMU,
    marginYEmu: SLIDE_HEIGHT_EMU - bottomY,
    maxCxEmu: CLIENT_LOGO_MAX_CX_EMU,
    maxCyEmu: CLIENT_LOGO_MAX_CY_EMU,
  };
}

export interface RenderPptxInput {
  templateBuffer: Buffer;
  data: ReportData;
  currencySymbol: string;
  /** AI-written copy per slide, keyed the same way as slideAiKey() below. Missing entries fall back to a placeholder string, matching callAI_'s own fallback. */
  aiCopyBySlideKey?: Map<string, AiCopy>;
  /** Optional custom cover-slide title — see fill-tags.ts's DEFAULT_REPORT_TITLE for the fallback. */
  reportTitle?: string | null;
  /** Agency name from account settings — drives the cover slide's "Prepared by ..." line (plain text, no logo) when set. */
  agencyName?: string | null;
  /** Client's uploaded logo, stored in its original format (see logo-processing.ts). Rendered on the cover slide only, left-aligned directly above the "Presented to" / client-name column. Absent: no change to the cover slide. */
  clientLogo?: ImageAsset | null;
  /**
   * True when `templateBuffer` is templates/meta-ads-light.pptx. The static
   * template slides (cover/campaign/table/legend) get their light colors
   * for free from that file's own swapped theme.xml — this flag only drives
   * the two slide builders that draw colors themselves rather than filling
   * a template shape: the from-scratch chart slide (buildChartSlideXml) and
   * the Combined Total table's Previous Month row highlight
   * (buildTableSlideXml), both of which hardcode a dark-template shade that
   * would otherwise render illegibly (e.g. white-on-white) against the
   * light template's own light surfaces.
   */
  isLightTemplate?: boolean;
  /** Pre-share editor visibility — omitted means include every slide (initial generation). */
  shareVisibility?: ShareVisibility;
  /** Published chart edits from share JSON — overrides projected chart slide content. */
  shareChart?: ShareChartData | null;
}

/** Every exported deck ends with the guide, including paused and regenerated reports. */
function appendMetricGuide(template: LoadedTemplate, slides: SlideToInsert[], isLightTemplate: boolean, entries: LegendEntry[] = []) {
  // Keep the guide to one readable template slide; additional metric cards
  // must not create a second page filled with repeated template definitions.
  slides.push({ xml: buildLegendSlideXml(template.legend.xml, entries, isLightTemplate), rels: template.legend.rels });
}

export async function renderPptx(input: RenderPptxInput): Promise<Buffer> {
  const {
    templateBuffer,
    data,
    currencySymbol,
    aiCopyBySlideKey,
    reportTitle,
    agencyName,
    clientLogo,
    isLightTemplate = false,
    shareVisibility,
    shareChart,
  } = input;
  const vis = shareVisibility;
  const showOverview = vis?.overview !== false;
  const showCombinedTotal = vis?.combinedTotal !== false;
  const campaignVisible = (name: string) => vis?.campaigns[name] !== false;
  const adSetVisible = (campaignName: string, adSetName: string) =>
    vis?.adSets[adSetVisibilityKey(campaignName, adSetName)] !== false;

  const template = await loadTemplate(templateBuffer);


  if (clientLogo) {
    // Logos are stored in whatever format they were uploaded in (see
    // logo-processing.ts) — templates/dark.pptx only declares a
    // package-level Default content type for "png", so a non-PNG logo
    // needs its own Default added here or the embedded media part has no
    // declared MIME type.
    template.contentTypesXml = ensureContentTypeDefault(template.contentTypesXml, clientLogo.extension, clientLogo.contentType);

    const embedded = embedImageInSlide(template.cover, clientLogo, clientLogoBox(), {
      baseName: "client-logo",
      shapeName: "Client Logo",
      style: CLIENT_LOGO_STYLE,
    });
    template.cover = embedded.slide;
    template.staticFiles.set(embedded.mediaPath, embedded.mediaBytes);
  }

  const slides: SlideToInsert[] = [];

  slides.push({
    xml: buildCoverSlideXml(template.cover, data.cover, {
      platform: data.platform,
      reportTitle: reportTitle || data.metaContent?.title,
      agencyName,
      reportType: data.metaContent?.reportKind === "CREATIVE" ? "CREATIVE" : data.reportType,
      isLightTemplate,
    }),
    rels: template.cover.rels,
  });

  const skipStandardSlides = data.creativeOnly === true || data.metaContent?.includeStandard === false;

  if (data.isPaused && !skipStandardSlides) {
    slides.push({
      xml: buildPausedSlideXml(
        template.campaign,
        data.cover.accountName,
        data.pausedMessage ?? "",
        data.cover.dateRange,
        data.reportType,
        data.platform,
        isLightTemplate,
      ),
      rels: template.campaign.rels,
    });
  } else if (!skipStandardSlides) {
    for (const slide of orderSlidesBySpend(data.campaignSlides.filter(slide => slide.ai.spendNum > 0))) {
      if (!campaignVisible(slide.campaignName)) continue;
      const ai = aiCopyBySlideKey?.get(slideAiKey(slide));
      slides.push({
        xml: buildCampaignOrAdSetSlideXml(
          template.campaign,
          slide,
          ai,
          data.reportType,
          data.platform,
          false,
          false,
          isLightTemplate,
        ),
        rels: template.campaign.rels,
      });
      // Dedicated adaptive pages preserve every extra selected metric.
      const extraPages = additionalMetricPages(slide);
      extraPages.forEach((metrics, index) => slides.push({
        xml: buildAdditionalMetricsSlideXml(slide, metrics, index, extraPages.length, template.background, isLightTemplate),
        rels: buildChartSlideRels(template.background.mediaTarget),
      }));
    }
    for (const slide of orderSlidesBySpend(data.adSetSlides.filter(slide => slide.ai.spendNum > 0))) {
      if (!adSetVisible(slide.campaignName, slide.adSetName)) continue;
      const ai = aiCopyBySlideKey?.get(slideAiKey(slide));
      slides.push({
        xml: buildCampaignOrAdSetSlideXml(
          template.campaign,
          slide,
          ai,
          data.reportType,
          data.platform,
          false,
          false,
          isLightTemplate,
        ),
        rels: template.campaign.rels,
      });
      const extraPages = additionalMetricPages(slide);
      extraPages.forEach((metrics, index) => slides.push({
        xml: buildAdditionalMetricsSlideXml(slide, metrics, index, extraPages.length, template.background, isLightTemplate),
        rels: buildChartSlideRels(template.background.mediaTarget),
      }));
    }
  }

  if (data.chart && showOverview && !skipStandardSlides) {
    const { buildChartSlideBundle } = await import("./chart-slide-render");
    const chartBundle = await buildChartSlideBundle(
      data.chart,
      currencySymbol,
      template.background,
      isLightTemplate,
      data.platform,
      {},
      shareChart,
    );
    slides.push({
      xml: chartBundle.xml,
      rels: buildChartSlideRels(template.background.mediaTarget),
    });
  }

  if (data.creative && !data.isPaused) {
    const creativeRels = buildCreativeSlideRels(template.background.mediaTarget);
    for (const slide of data.creative.overviewSlides) {
      slides.push({
        xml: buildCreativeOverviewSlideXml(slide, template.background, isLightTemplate),
        rels: creativeRels,
      });
    }
    for (const slide of data.creative.topSlides) {
      slides.push({
        xml: buildCreativeTopSlideXml(slide, template.background, isLightTemplate),
        rels: creativeRels,
      });
    }
    if (data.creative.videoSlide) {
      slides.push({
        xml: buildCreativeVideoSlideXml(data.creative.videoSlide, template.background, isLightTemplate),
        rels: creativeRels,
      });
    }
    if (data.creative.fatigueSlide) {
      slides.push({
        xml: buildCreativeFatigueSlideXml(data.creative.fatigueSlide, template.background, isLightTemplate),
        rels: creativeRels,
      });
    }
  }

  if (showCombinedTotal && !skipStandardSlides) {
  slides.push({
    xml: buildTableSlideXml(
      template.table,
      data.periodRow,
      data.mtdRow,
      data.tableHeaderLabels,
      data.reportType,
      isLightTemplate,
      data.platform,
      data.combinedTotalStory ?? "",
    ),
    rels: template.table.rels,
  });
  }
  appendMetaContentSlides(template,slides,data.metaContent,isLightTemplate);
  appendMetricGuide(template, slides, isLightTemplate, collectLegendEntries(data));

  return assemblePptx(template, slides);
}

// ─────────────────────────── Comparison reports ────────────────────────────
//
// A separate top-level entry point from renderPptx above — comparison
// reports have their own slide order (Cover → one comparison campaign slide
// per campaign → summary table → metric guide; no MTD chart or ad-set slides) and their own from-scratch slide builders (see
// comparison-slides.ts), so this doesn't branch inside renderPptx/ReportData
// at all, matching the same "separate, parallel pipeline" split
// report-data.ts's buildComparisonReportData already establishes on the
// data side.

/** Same shape as buildChartSlideRels/buildLegendSlideRels above — the comparison campaign/summary slides are also built from scratch, so each needs its own generated rels rather than reusing a template slide's. */
function buildComparisonSlideRels(backgroundMediaTarget: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout2.xml"/>' +
    `<Relationship Id="${COMPARISON_BG_REL_ID}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${backgroundMediaTarget}"/>` +
    "</Relationships>"
  );
}

export interface RenderComparisonPptxInput {
  templateBuffer: Buffer;
  data: ComparisonReportData;
  /** Optional custom cover-slide title — see fill-tags.ts's DEFAULT_COMPARISON_REPORT_TITLE for the fallback. */
  reportTitle?: string | null;
  /** Agency name from account settings — drives the cover slide's "Prepared by ..." line, same as renderPptx. */
  agencyName?: string | null;
  /** Light-template palette for from-scratch comparison slides — see renderPptx.isLightTemplate. */
  isLightTemplate?: boolean;
  clientLogo?: ImageAsset | null;
}

export async function renderComparisonPptx(input: RenderComparisonPptxInput): Promise<Buffer> {
  const { templateBuffer, data, reportTitle, agencyName, isLightTemplate = false } = input;
  const template = await loadTemplate(templateBuffer);
  if (input.clientLogo) {
    const logo = input.clientLogo;
    template.contentTypesXml = ensureContentTypeDefault(template.contentTypesXml, logo.extension, logo.contentType);
    const embedded = embedImageInSlide(template.cover, logo, clientLogoBox(), { baseName: "client-logo", shapeName: "Client Logo", style: CLIENT_LOGO_STYLE });
    template.cover = embedded.slide;
    template.staticFiles.set(embedded.mediaPath, embedded.mediaBytes);
  }

  const slides: SlideToInsert[] = [];

  slides.push({
    xml: buildComparisonCoverSlideXml(template.cover, data, { agencyName, reportTitle, isLightTemplate }),
    rels: template.cover.rels,
  });

  for (const campaign of data.campaigns.filter(item => (item.metricsA.spend.value > 0 || item.metricsB.spend.value > 0))) {
    if (campaign.narrative) slides.push({xml: buildClientNarrativeSlide(`${campaign.campaignName} · Overview`, `Period A (${data.periodATitle ?? "Period A"}): ${data.periodALabel} · Period B (${data.periodBTitle ?? "Period B"}): ${data.periodBLabel} · ${campaign.objective}`, campaign.narrative, isLightTemplate), rels: buildComparisonSlideRels(template.background.mediaTarget)});
    slides.push({
      xml: buildComparisonCampaignSlideXml(campaign, data.periodALabel, data.periodBLabel, template.background, isLightTemplate, { a: data.periodATitle ?? "PERIOD A", b: data.periodBTitle ?? "PERIOD B" }),
      rels: buildComparisonSlideRels(template.background.mediaTarget),
    });
    const pages = paginateComparisonMetrics(campaign.additionalMetrics ?? []);
    pages.forEach((metrics, page) => slides.push({ xml: buildComparisonExtraSlide({ periodATitle: data.periodATitle, periodBTitle: data.periodBTitle, campaignName: campaign.campaignName, metrics, periodALabel: data.periodALabel, periodBLabel: data.periodBLabel, page, pages: pages.length, background: template.background, isLightTemplate }), rels: buildComparisonSlideRels(template.background.mediaTarget) }));
  }

  const summaryPages = comparisonSummaryPages(data.campaigns);
  summaryPages.forEach((page, index) => slides.push({
    xml: buildComparisonSummarySlideXml(data, template.background, isLightTemplate, { ...page, page: index, pages: summaryPages.length }),
    rels: buildComparisonSlideRels(template.background.mediaTarget),
  }));

  const comparisonGuideEntries: LegendEntry[] = [
    { term: "AD SPEND", explanation: "" },
    { term: "REACH", explanation: "" },
    ...data.campaigns.flatMap(campaign => [
      { term: campaign.objective, explanation: "" },
      { term: campaign.costLabel, explanation: "" },
      ...(campaign.additionalMetrics ?? []).map(metric => ({
        term: metric.label,
        explanation: findMetaMetricByKey(metric.key)?.explanation ?? findGoogleMetricByKey(metric.key)?.explanation ?? metric.label,
      })),
    ]),
  ];
  appendMetricGuide(template, slides, isLightTemplate, comparisonGuideEntries);
  return assemblePptx(template, slides);
}

export interface RenderHistoricalPptxInput {
  templateBuffer: Buffer;
  data: HistoricalReportData;
  reportTitle?: string | null;
  agencyName?: string | null;
  clientLogo?: ImageAsset | null;
  isLightTemplate?: boolean;
  shareVisibility?: ShareVisibility;
  coverOverride?: Partial<ReportData["cover"]>;
  aiCopyBySlideKey?: Map<string, AiCopy>;
}

/** Multi-Month Historical — cover, campaign + month-total slides, and a final comparison table. */
export async function renderHistoricalPptx(input: RenderHistoricalPptxInput): Promise<Buffer> {
  const { templateBuffer, data, reportTitle, agencyName, clientLogo, isLightTemplate = false, aiCopyBySlideKey } = input;
  const template = await loadTemplate(templateBuffer);

  if (clientLogo) {
    template.contentTypesXml = ensureContentTypeDefault(template.contentTypesXml, clientLogo.extension, clientLogo.contentType);
    const embedded = embedImageInSlide(template.cover, clientLogo, clientLogoBox(), {
      baseName: "client-logo",
      shapeName: "Client Logo",
      style: CLIENT_LOGO_STYLE,
    });
    template.cover = embedded.slide;
    template.staticFiles.set(embedded.mediaPath, embedded.mediaBytes);
  }

  const cover = {
    accountName: data.accountName,
    reportDate: data.reportDate,
    dateRange: data.monthsLabel,
    healthBadge: "Multi-Month",
    healthScore: 0,
    budgetSummary: "",
  };

  const slides: SlideToInsert[] = input.shareVisibility?.cover === false ? [] : [
    {
      xml: buildCoverSlideXml(template.cover, { ...cover, ...input.coverOverride }, {
        reportTitle,
        agencyName,
        reportType: "HISTORICAL",
        platform: data.platform,
        isLightTemplate,
      }),
      rels: template.cover.rels,
    },
  ];

  if (data.metaContent?.includeStandard !== false) {
  if (data.isPaused) {
    slides.push({
      xml: buildPausedSlideXml(
        template.campaign,
        data.accountName,
        "No campaign spend found in the selected months.",
        data.monthsLabel,
        "MONTHLY",
        data.platform,
        isLightTemplate,
      ),
      rels: template.campaign.rels,
    });
  } else {
    // Month sections remain independent of detail visibility, including identically named ad sets.
    const months = [...new Set([
      ...(data.monthlyCharts ?? []).map(item => item.monthLabel),
      ...data.slides.map(slide => slide.ai.dateRange),
      ...(data.adSetSlides ?? []).map(slide => slide.ai.dateRange),
    ])];
    for (const monthLabel of months) {
      for (const slide of orderSlidesBySpend(data.slides.filter(item => item.ai.dateRange === monthLabel && item.ai.spendNum > 0))) {
        const ai = aiCopyBySlideKey?.get(`campaign:${historicalSlideShareKey(slide)}`);
        slides.push({ xml: buildCampaignOrAdSetSlideXml(template.campaign, slide, ai, "MONTHLY", data.platform, false, false, isLightTemplate), rels: template.campaign.rels });
        const pages = additionalMetricPages(slide);
        pages.forEach((metrics, index) => slides.push({ xml: buildAdditionalMetricsSlideXml(slide, metrics, index, pages.length, template.background, isLightTemplate), rels: buildChartSlideRels(template.background.mediaTarget) }));
      }
      for (const adSet of orderSlidesBySpend((data.adSetSlides ?? []).filter(item => item.ai.dateRange === monthLabel && item.ai.spendNum > 0))) {
        const key = `adset:${monthLabel} — ${adSet.campaignName}/${adSet.adSetName}`;
        slides.push({ xml: buildCampaignOrAdSetSlideXml(template.campaign, adSet, aiCopyBySlideKey?.get(key) ?? buildHistoricalSlideCopy(adSet), "MONTHLY", data.platform, false, false, isLightTemplate), rels: template.campaign.rels });
        const pages = additionalMetricPages(adSet);
        pages.forEach((metrics, index) => slides.push({ xml: buildAdditionalMetricsSlideXml(adSet, metrics, index, pages.length, template.background, isLightTemplate), rels: buildChartSlideRels(template.background.mediaTarget) }));
      }
      const chart = data.monthlyCharts?.find(item => item.monthLabel === monthLabel)?.chart;
      if (chart && input.shareVisibility?.overview !== false) {
        const { buildChartSlideBundle } = await import("./chart-slide-render");
        const bundle = await buildChartSlideBundle(chart, data.currencySymbol ?? "$", template.background, isLightTemplate, data.platform);
        slides.push({ xml: bundle.xml, rels: buildChartSlideRels(template.background.mediaTarget) });
      }
    }

    if (input.shareVisibility?.combinedTotal !== false && data.comparisonRows.length > 0) {
      // The template fits one header and six 51-point rows above the reach note.
      const rowsPerPage = 6;
      const pageCount = Math.ceil(data.comparisonRows.length / rowsPerPage);
      for (let page = 0; page < pageCount; page++) {
        slides.push({
          xml: buildHistoricalTableSlideXml(
            template.table,
            data.comparisonRows.slice(page * rowsPerPage, (page + 1) * rowsPerPage),
            data.tableHeaderLabels,
            isLightTemplate,
            data.platform,
            page + 1,
            pageCount,
          ),
          rels: template.table.rels,
        });
      }
    }
  }

  }
  appendMetaContentSlides(template,slides,data.metaContent,isLightTemplate);
  if (input.shareVisibility?.metricGuide !== false) appendMetricGuide(template, slides, isLightTemplate, collectLegendEntries({ platform: data.platform, campaignSlides: data.slides, adSetSlides: data.adSetSlides ?? [], tableHeaderLabels: data.tableHeaderLabels, metaContent: data.metaContent }));
  return assemblePptx(template, slides);
}

export interface RenderDayBreakdownPptxInput {
  templateBuffer: Buffer;
  data: DayBreakdownReportData;
  reportTitle?: string | null;
  agencyName?: string | null;
  clientLogo?: ImageAsset | null;
  isLightTemplate?: boolean;
  shareVisibility?: ShareVisibility;
  coverOverride?: Partial<ReportData["cover"]>;
}

/** Day-by-Day — cover plus paginated account-level daily table slides. */
export async function renderDayBreakdownPptx(input: RenderDayBreakdownPptxInput): Promise<Buffer> {
  const { templateBuffer, data, reportTitle, agencyName, clientLogo, isLightTemplate = false } = input;
  const template = await loadTemplate(templateBuffer);

  if (clientLogo) {
    template.contentTypesXml = ensureContentTypeDefault(template.contentTypesXml, clientLogo.extension, clientLogo.contentType);
    const embedded = embedImageInSlide(template.cover, clientLogo, clientLogoBox(), {
      baseName: "client-logo",
      shapeName: "Client Logo",
      style: CLIENT_LOGO_STYLE,
    });
    template.cover = embedded.slide;
    template.staticFiles.set(embedded.mediaPath, embedded.mediaBytes);
  }

  const cover = {
    accountName: data.accountName,
    reportDate: `${data.periodLabel ?? "Daily report"} · ${data.rangeLabel}`,
    dateRange: data.rangeLabel,
    healthBadge: "Daily",
    healthScore: 0,
    budgetSummary: "",
  };

  const slides: SlideToInsert[] = input.shareVisibility?.cover === false ? [] : [
    {
      xml: buildCoverSlideXml(template.cover, { ...cover, ...input.coverOverride }, {
        reportTitle,
        agencyName,
        reportType: "DAY_BREAKDOWN",
        platform: data.platform,
        isLightTemplate,
      }),
      rels: template.cover.rels,
    },
  ];

  if (!data.isPaused && input.shareVisibility?.combinedTotal !== false) (data.presentation?.summaryPages ?? []).forEach((metrics,index,pages)=>slides.push({xml:buildDailySummarySlide(template.campaign,metrics,data.accountName,`${data.periodLabel ?? "Daily report"} · ${data.rangeLabel}`,index === 0 ? dailyClientCopy(data.presentation!.summaryPages.flat(),data.dayRows) : {summary:"Additional metrics for the same selected period.",insights:"See the first summary slide for the overall observations."},index,pages.length,isLightTemplate),rels:template.campaign.rels}));

  if (data.isPaused) {
    slides.push({
      xml: buildPausedSlideXml(
        template.campaign,
        data.accountName,
        "No campaign spend found in the selected date range.",
        data.rangeLabel,
        "DAILY",
        data.platform,
        isLightTemplate,
      ),
      rels: template.campaign.rels,
    });
  } else {
    const pages = input.shareVisibility?.combinedTotal === false ? [] : dailyMainTablePages(data);
    const slideCount = pages.length;
    pages.forEach((page, index) => {
      slides.push({
        xml: buildDailyTableGridSlideXml(template.table, page.grid, isLightTemplate, index, slideCount, page.columnPage, page.columnPages),
        rels: template.table.rels,
      });
    });
  }

  if (input.shareVisibility?.metricGuide !== false) appendMetricGuide(template, slides, isLightTemplate, dailyExtraMetricGuide(data.additionalTables, data.tableHeaderLabels.resultColumns, data.dailyExcludedMetricKeys));
  return assemblePptx(template, slides);
}

export interface RenderWebsitePptxInput {
  templateBuffer: Buffer;
  data: WebsiteReportData;
  accountName: string;
  agencyName?: string | null;
  isLightTemplate?: boolean;
}

export async function renderWebsitePptx(input: RenderWebsitePptxInput): Promise<Buffer> {
  const { templateBuffer, data, accountName, agencyName, isLightTemplate = false } = input;
  const template = await loadTemplate(templateBuffer);
  const tableRels = buildWebsiteSlideRels(template.background.mediaTarget);
  const breakdowns = normalizeBreakdowns(data.breakdowns ?? DEFAULT_WEBSITE_BREAKDOWNS);

  const slides: SlideToInsert[] = [
    {
      xml: buildWebsiteCoverSlideXml(template.cover, data, { agencyName, accountName, isLightTemplate }),
      rels: template.cover.rels,
    },
    {
      xml: buildWebsiteOverviewSlideXml(template.campaign, data, isLightTemplate),
      rels: template.campaign.rels,
    },
  ];

  if (data.conversionMetrics.length > 0) {
    slides.push({
      xml: buildWebsiteConversionSlideXml(template.campaign, data, isLightTemplate),
      rels: template.campaign.rels,
    });
  }

  if (breakdowns.device) {
    slides.push({
      xml: buildWebsiteDeviceTableSlideXml(data, template.background, isLightTemplate),
      rels: tableRels,
    });
  }

  if (breakdowns.channels) {
    slides.push({
      xml: buildWebsiteChannelTableSlideXml(data, template.background, isLightTemplate),
      rels: tableRels,
    });
  }

  if (breakdowns.geo) {
    slides.push({
      xml: buildWebsiteGeoTableSlideXml(data, template.background, isLightTemplate),
      rels: tableRels,
    });
  }

  if (breakdowns.campaigns) {
    slides.push({
      xml: buildWebsiteCampaignTableSlideXml(data, template.background, isLightTemplate),
      rels: tableRels,
    });
  }

  if (breakdowns.sources) {
    slides.push({
      xml: buildWebsiteSourceTableSlideXml(data, template.background, isLightTemplate),
      rels: tableRels,
    });
  }

  if (breakdowns.demographics) {
    slides.push({
      xml: buildWebsiteDemographicsSlideXml(data, template.background, isLightTemplate),
      rels: tableRels,
    });
  }

  if (breakdowns.operatingSystem) {
    slides.push({
      xml: buildWebsiteTechTableSlideXml(data, template.background, "Operating System", "OS", data.operatingSystems, isLightTemplate),
      rels: tableRels,
    });
  }

  if (breakdowns.browser) {
    slides.push({
      xml: buildWebsiteTechTableSlideXml(data, template.background, "Browser", "BROWSER", data.browsers, isLightTemplate),
      rels: tableRels,
    });
  }

  if (breakdowns.newVsReturning) {
    slides.push({
      xml: buildWebsiteAudienceSlideXml(data, template.background, isLightTemplate),
      rels: tableRels,
    });
  }

  if (breakdowns.dayOfWeek) {
    slides.push({
      xml: buildWebsiteTimeTableSlideXml(data, template.background, "Sessions by Day of Week", "DAY", data.dayOfWeek, isLightTemplate),
      rels: tableRels,
    });
  }

  if (breakdowns.hourOfDay) {
    slides.push({
      xml: buildWebsiteTimeTableSlideXml(data, template.background, "Sessions by Hour", "HOUR", data.hourOfDay, isLightTemplate),
      rels: tableRels,
    });
  }

  if (breakdowns.conversionEvents) {
    slides.push({
      xml: buildWebsiteConversionEventsSlideXml(data, template.background, isLightTemplate),
      rels: tableRels,
    });
  }

  if (breakdowns.topPages && data.topPages.length > 0) {
    slides.push({
      xml: buildWebsiteTopPagesSlideXml(data, template.background, isLightTemplate),
      rels: tableRels,
    });
  }

  appendMetricGuide(template, slides, isLightTemplate, [
    { term: "Users", explanation: "Distinct users reported by Google Analytics for the selected period." },
    { term: "Sessions", explanation: "Visits recorded by Google Analytics during the selected period." },
    { term: "Engaged sessions", explanation: "Sessions meeting the engagement criteria configured in Google Analytics." },
    { term: "Engagement rate", explanation: "Engaged sessions divided by total sessions, expressed as a percentage." },
    { term: "Conversions", explanation: "Conversion or key-event occurrences returned by the connected analytics source." },
    { term: "Conversion rate", explanation: "The source-reported conversion rate for the corresponding row or metric." },
    { term: "Page views", explanation: "Recorded page views; repeated views of a page can be counted." },
    { term: "New users", explanation: "Users recorded as visiting for the first time by Google Analytics." },
    { term: "Returning users", explanation: "Users recorded as having visited previously by Google Analytics." },
    { term: "Source / medium", explanation: "Where traffic originated and the traffic category assigned to it." },
    { term: "Channel", explanation: "A grouping of traffic sources, such as organic search or paid social." },
    { term: "MTD", explanation: "Month to date: the selected portion of the current calendar month." },
  ]);
  return assemblePptx(template, slides);
}
