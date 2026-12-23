import type { WizardSourceSession } from "../wizard-preview-cache";
import { resolveClientUser } from "@/lib/client-provider-connections";
import {buildMetaContentPresentation} from "../meta-report-content/data";
import {metaContentRanges,standaloneMetaRange} from "../meta-report-content/range";
import { metaApiSelectionCoverageError } from "../meta-api-selection-coverage";
import { decryptMetaToken } from "@/lib/meta-token-storage";
import { ServiceError } from "@/lib/service-error";
import { detectCsvCurrency, resolveReportCurrencySymbol, sourceHeaders } from "../csv-currency";
import { getCalendarDateInTimezone } from "../dates";
import { alignCsvReportFormData, csvReportNow, csvReportingCalendar } from "../csv-reporting-calendar";
import { prepareMonthlyCsvFacts, monthlyFactSelectionError } from "../monthly-csv-grain";
/**
 * Shared standard-report input assembly for generate + preview routes.
 */

import type { Client } from "@/generated/prisma/client";
import type { Platform } from "../google-columns";
import type { ColumnMap, NreRow } from "../columns";
import type { ReportData, ReportType } from "../report-data";
import { CURRENCY_SYMBOLS } from "../format";
import { adsManagerName } from "../platform-reporting";
import { resolveDateSelection } from "../resolve-date-selection";
import { resolveWeeklyPreviousMonthRows } from "../previous-month-data";
import { detectAdNameColumn, hasAdLevelData } from "../ad-level";
import { filterNreRowsByDateRange, computeCsvDateBounds } from "../date-range";
import { selectedSinglePeriod, reportPeriodAnchor } from "../report-period-selection";
import { parseObjectiveCache } from "../objective-cache";
import {
  campaignMetricOverridesSchema,
  campaignObjectivesSchema,
  dateSelectionSchema,
  parseJsonFormField,
  reportTypeSchema,
  selectedAdSetsSchema,
  selectedCampaignsSchema,
  selectedMetricsSchema,
  resolveIncludePreviousMonthComparison,
  resolveShowBudgetPacingOnCover,
  resolveCsvAlignResults,
} from "@/lib/validators/report-wizard";
import { createReportEngine } from "./report-engine-impl";
import { prisma } from "@/lib/prisma";
import { ensureFreshMetaAccessToken } from "@/lib/meta-api";
import {
  collectReportReachDateRanges,
  parseMetaAdAccountIdFromForm,
  resolveMetaCampaignPeriodReachForWizard,
  sessionMapsCoverReachRanges,
} from "../resolve-meta-campaign-reach-for-wizard";
import type { MetaCampaignPeriodReachMaps } from "../campaign-period-reach-maps";
import type { AiCopy } from "@/lib/pptx/fill-tags";
import { computeWizardStandardReportFingerprint } from "../wizard-report-config-fingerprint";
import { loadWizardPreviewReportCache } from "../wizard-preview-cache";

export interface BuildStandardReportWizardInput {
  now?: Date;
  client: Client;
  mtdParsed: { colMap: ColumnMap; rows: NreRow[]; headers: string[]; reportSelection?: import("../meta-report-content/selection").MetaReportSelection; metaReportContent?: import("../meta-report-content/types").MetaReportContent };
  formData: FormData | null;
  platform: Platform;
  metaCampaignPeriodReachFromSession?: MetaCampaignPeriodReachMaps;
  metaAdAccountIdFromSession?: string;
}

export type BuildStandardReportWizardResult = { data: ReportData } | { error: string };

export type ResolveStandardReportForGenerateResult =
  | { data: ReportData; fromPreviewCache: boolean; aiCopyPrecalc?: Record<string, AiCopy> }
  | { error: string };

/** Generate route — reuse preview-built report (and warmed AI) when config matches. */
export async function resolveStandardReportForGenerate(
  input: BuildStandardReportWizardInput & {
    userId: string;
    uploadSessionId?: string;
    fileHash?: string;
    sourceSession?: WizardSourceSession;
  },
): Promise<ResolveStandardReportForGenerateResult> {
  const fileHash = input.fileHash ?? "";
  if (input.uploadSessionId && fileHash) {
    const fingerprint = computeWizardStandardReportFingerprint({
      fileHash,
      client: input.client,
      platform: input.platform,
      formData: input.formData,
    });
    const cached = await loadWizardPreviewReportCache(
      input.userId,
      input.client.id,
      input.uploadSessionId,
      fingerprint,
      input.sourceSession,
    );
    if (cached) {
      return {
        data: cached.reportData,
        fromPreviewCache: true,
        aiCopyPrecalc: cached.aiCopy,
      };
    }
  }

  const built = await buildStandardReportForWizard(input);
  if ("error" in built) return built;
  return { data: built.data, fromPreviewCache: false };
}

export async function buildStandardReportForWizard(
  input: BuildStandardReportWizardInput,
): Promise<BuildStandardReportWizardResult> {
  let now = input.now ?? new Date();
  const { client, mtdParsed, formData, platform, metaCampaignPeriodReachFromSession, metaAdAccountIdFromSession } =
    input;
  const sourceNow = now;
  if(mtdParsed.reportSelection&&!mtdParsed.metaReportContent)return {error:"Prepare the selected report data before generating."};
  const apiCoverageError = metaApiSelectionCoverageError(formData, mtdParsed.rows, client.timezone, now);
  if (apiCoverageError) return { error: apiCoverageError };
  alignCsvReportFormData(formData, mtdParsed.rows, client.timezone, now);
  now = csvReportNow(mtdParsed.rows, now, client.timezone);
  const engine = createReportEngine(platform);

  const selectedCampaigns = formData ? parseJsonFormField(formData, "selectedCampaigns", selectedCampaignsSchema) : undefined;
  const selectedAdSets = formData ? parseJsonFormField(formData, "selectedAdSets", selectedAdSetsSchema) : undefined;
  const selectedMetrics = formData ? parseJsonFormField(formData, "selectedMetrics", selectedMetricsSchema) : undefined;
  const campaignObjectives = formData ? parseJsonFormField(formData, "campaignObjectives", campaignObjectivesSchema) : undefined;
  const campaignMetricOverrides = formData
    ? parseJsonFormField(formData, "campaignMetricOverrides", campaignMetricOverridesSchema)
    : undefined;
  const dateSelection = formData ? parseJsonFormField(formData, "dateSelection", dateSelectionSchema) : undefined;

  if (formData?.has("dateSelection") && !dateSelection) return { error: "Invalid report period. Choose the dates again." };

  const parsedReportType = formData ? parseJsonFormField(formData, "reportType", reportTypeSchema) : undefined;
  const adNameColumn = detectAdNameColumn(mtdParsed.headers);

  let reportType: ReportType = "WEEKLY";
  if (parsedReportType === "MONTHLY") reportType = "MONTHLY";
  else if (parsedReportType === "DAILY") reportType = "DAILY";
  else if (parsedReportType === "CREATIVE") reportType = "CREATIVE";
  else if (parsedReportType === "QUARTER") reportType = "QUARTER";
  else if (parsedReportType === "YTD") reportType = "YTD";

  if (parsedReportType === "CREATIVE" && !hasAdLevelData(mtdParsed.headers)) {
    return {
      error: `Creative reporting requires an Ad-level CSV with an Ad Name column. Export from ${adsManagerName(platform)} → Ads tab with daily breakdown.`,
    };
  }

  let weeklyRange: { startIso: string; endIso: string } | undefined;
  let sourceRows = mtdParsed.rows;
  if (reportType === "MONTHLY") {
    const grain = prepareMonthlyCsvFacts(sourceRows);
    if (grain.errors.length) return { error: grain.errors.join(" ") };
  }
  if (reportType === "DAILY" || reportType === "MONTHLY") {
    let range;
    try { range = selectedSinglePeriod(reportType, dateSelection, now, client.timezone)!; }
    catch (error) { return { error: (error as Error).message }; }
    const factError = monthlyFactSelectionError(sourceRows, range);
    if (factError) return { error: factError };
    const bounds = computeCsvDateBounds(sourceRows);
    const partialFallbackMonth = reportType === "MONTHLY" && csvReportingCalendar(bounds, sourceNow, client.timezone).adjusted && bounds?.minIso.slice(0, 7) === range.startIso.slice(0, 7);
    if (!bounds || (!partialFallbackMonth && bounds.minIso > range.startIso) || bounds.maxIso < range.endIso) return { error: `CSV must cover ${range.startIso} through ${range.endIso}. Export the full selected period, including zero-delivery days where available.` };
    sourceRows = filterNreRowsByDateRange(sourceRows, range);
    if (reportType === "MONTHLY") now = reportPeriodAnchor(range.endIso, client.timezone);
    else weeklyRange = range;
  } else if (reportType !== "CREATIVE" && reportType !== "QUARTER" && reportType !== "YTD") {
    const dateResolution = mtdParsed.reportSelection ? (()=>{try{return{ok:true,weeklyRange:standaloneMetaRange(mtdParsed.rows,dateSelection,client.timezone,sourceNow)}}catch(error){return{ok:false,error:(error as Error).message}}})() : resolveDateSelection(mtdParsed.rows, dateSelection, now, client.timezone);
    if (!dateResolution.ok) {
      return { error: dateResolution.error || "Invalid date selection." };
    }
    weeklyRange = dateResolution.weeklyRange;
  }

  const includePreviousMonthComparison = !mtdParsed.reportSelection && reportType === "WEEKLY" && resolveIncludePreviousMonthComparison(formData);
  const previousSelection = formData ? parseJsonFormField(formData, "previousMonthSelectedCampaigns", selectedCampaignsSchema) : undefined;
  const periodRows = includePreviousMonthComparison ? await resolveWeeklyPreviousMonthRows(mtdParsed.rows, client, previousSelection, now) : undefined;
  if (includePreviousMonthComparison && !periodRows) return { error: "Your import does not cover the full previous month. Upload a CSV covering that month to include its totals." };

  const metaAdAccountId = parseMetaAdAccountIdFromForm(formData) ?? metaAdAccountIdFromSession;
  let metaAccessToken: string | null = null;
  if (platform === "META" && !mtdParsed.reportSelection && metaAdAccountId) {
    const reachRanges = collectReportReachDateRanges({
      mtdDailyRows: mtdParsed.rows,
      timezone: client.timezone,
      dateSelection,
      now,
    });
    const skipMetaLiveFetch = sessionMapsCoverReachRanges(metaCampaignPeriodReachFromSession, reachRanges);
    if (!skipMetaLiveFetch) {
      const user = await resolveClientUser(await prisma.user.findUnique({
        where: { id: client.userId },
        select: { metaAccessToken: true, metaTokenExpiresAt: true, metaAdsEnabled: true },
      }), client);
      if (user?.metaAdsEnabled && user.metaAccessToken) {
        let decrypted: string | null = null;
        try {
          decrypted = decryptMetaToken(user.metaAccessToken);
        } catch (error) {
          // Live reach enrichment is optional for uploaded CSVs. A missing or
          // replaced token-protection key must not prevent source reporting.
          // Keep the grant untouched; API connection flows still require reconnect.
          if (!(error instanceof ServiceError && [409, 503].includes(error.status))) throw error;
        }
        if (decrypted) {
          const fresh = await ensureFreshMetaAccessToken({
            accessToken: decrypted,
            tokenExpiresAt: user.metaTokenExpiresAt,
          });
          metaAccessToken = fresh.accessToken;
        }
      }
    }
  }

  const metaCampaignPeriodReach = await resolveMetaCampaignPeriodReachForWizard({
    platform,
    mtdDailyRows: mtdParsed.rows,
    timezone: client.timezone,
    dateSelection,
    sessionMaps: metaCampaignPeriodReachFromSession,
    metaAdAccountId,
    metaAccessToken,
    now,
  });

  const currencyCheck = detectCsvCurrency([...mtdParsed.headers, ...sourceHeaders(periodRows ?? [])], [...mtdParsed.rows, ...(periodRows ?? [])]);
  if (currencyCheck.error) return { error: currencyCheck.error };
  const reportCurrency = resolveReportCurrencySymbol([...mtdParsed.headers, ...sourceHeaders(periodRows ?? [])], [...mtdParsed.rows, ...(periodRows ?? [])], CURRENCY_SYMBOLS[client.currency]);
  const budgetCurrencyMatches = reportCurrency === CURRENCY_SYMBOLS[client.currency];
  const data = engine.buildStandard({
    now,
    accountName: client.accountName,
    currencySymbol: reportCurrency,
    timezone: client.timezone,
    monthlyBudget: budgetCurrencyMatches ? client.monthlyBudget : null,
    showBudgetPacingOnCover: budgetCurrencyMatches && resolveShowBudgetPacingOnCover(formData, client.showBudgetPacingOnCover),
    alignResultsWithCsvExport: resolveCsvAlignResults(formData),
    mtdDailyRows: sourceRows,
    periodRows,
    selectedCampaigns: selectedCampaigns ?? null,
    selectedAdSets: selectedAdSets ?? null,
    weeklyRange,
    reportType,
    selectedMetrics,
    campaignObjectives,
    campaignMetricOverrides,
    objectiveCache: parseObjectiveCache(client.campaignObjectiveCache),
    adNameColumn,
    creativeOnly: reportType === "CREATIVE",
    platform,
    metaCampaignPeriodReach,
  });

  if (mtdParsed.metaReportContent) {
    try {
      data.metaContent = buildMetaContentPresentation(mtdParsed.metaReportContent, metaContentRanges({reportType,dateSelection,reportSelection:mtdParsed.reportSelection,rows:mtdParsed.rows,timezone:client.timezone,now:sourceNow}),selectedCampaigns??null,reportCurrency);
    } catch(error) { return {error:error instanceof Error?error.message:"Refresh audience and creative sections."}; }
  }
  data.currencySymbol = reportCurrency;
  const generated = getCalendarDateInTimezone(sourceNow, client.timezone);
  data.cover.reportDate = `${String(generated.month).padStart(2, "0")}-${String(generated.day).padStart(2, "0")}-${generated.year}`;
  return { data };
}
