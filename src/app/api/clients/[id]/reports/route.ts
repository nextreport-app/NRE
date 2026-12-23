import { DEFERRED_LAUNCH_NOTICE, isActiveReportPlatform } from "@/lib/meta-launch-scope";
import { readReportDesignSelection } from "@/lib/nre/report-design-selection";
import {buildMetaContentPresentation} from "@/lib/nre/meta-report-content/data";
import { metaApiSelectionCoverageError } from "@/lib/nre/meta-api-selection-coverage";
import { detectCsvCurrency, resolveReportCurrencySymbol, sourceHeaders } from "@/lib/nre/csv-currency";
import { dailyMainTablePages } from "@/lib/nre/daily-report-presentation";
import { alignCsvReportFormData, csvReportNow } from "@/lib/nre/csv-reporting-calendar";
import { guardReportGeneration } from "@/lib/quality-agents/generation-guard";
import { enforceWizardLimits } from "@/lib/usage-rate-limit";
import { createReportWithinCapacity } from "@/lib/report-capacity";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteReportFile } from "@/lib/storage";
import { resolveWizardMtdFromFormData } from "@/lib/nre/resolve-wizard-upload";
import {
  dispatchReportGenerationJob,
  scheduleReportGenerationJob,
} from "@/lib/nre/dispatch-report-generation-job";
import {
  serializeReportGenerationJob,
  type ComparisonReportJobPayload,
  type DayBreakdownReportJobPayload,
  type HistoricalReportJobPayload,
  type PreviousMonthSummaryJobPayload,
  type StandardReportJobPayload,
} from "@/lib/nre/report-generation-job-payload";
import { createReportEngine } from "@/lib/nre/report-engine";
import { resolveStandardReportForGenerate } from "@/lib/nre/report-engine/build-standard-from-wizard";
import { generateShareToken } from "@/lib/share-token";
import { defaultReportDisplayName } from "@/lib/nre/report-display-name";
import { CURRENCY_SYMBOLS } from "@/lib/nre/format";
import { validateHistoricalReportInput } from "@/lib/nre/historical-report-data";
import { validateDayBreakdownReportInput } from "@/lib/nre/day-breakdown-report-data";
import { resolveDateSelection } from "@/lib/nre/resolve-date-selection";
import { apiErrorResponse } from "@/lib/api-error";
import { requireActiveSubscription } from "@/lib/subscription-guard";
import { resolveWeeklyPreviousMonthRows, loadPreviousMonthDataRowsForCampaigns } from "@/lib/nre/previous-month-data";
import { validateComparisonReportCoverage } from "@/lib/nre/comparison-coverage";
import { computeCsvDateBounds } from "@/lib/nre/date-range";
import { mergeObjectiveCache, parseObjectiveCache } from "@/lib/nre/objective-cache";
import {
  campaignMetricOverridesSchema,
  campaignObjectivesSchema,
  comparisonPeriodSchema,
  comparisonMetricKeysSchema,
  dailyExcludedMetricKeysSchema,
  confirmedCampaignObjectivesSchema,
  dateSelectionSchema,
  historicalMonthCountSchema,
  parseJsonFormField,
  platformSchema,
  reportTitleSchema,
  reportTypeSchema,
  selectedCampaignsSchema,
  selectedAdSetsSchema,
  selectedMetricsSchema,
  uploadSessionIdSchema,
  resolveIncludePreviousMonthComparison,
  parseBooleanFormField,
} from "@/lib/validators/report-wizard";
import { META_HYBRID_API_CSV_IMPORT_NOTE } from "@/lib/nre/meta-api-sync/hybrid-import-note";

/** Comparison / day-table renders are fast (no AI) — finish in-request so the wizard is not stuck polling. */
export const maxDuration = 300;

async function respondAfterReportGeneration(reportId: string, shareToken?: string | null) {
  await dispatchReportGenerationJob(reportId);
  const row = await prisma.report.findUnique({
    where: { id: reportId },
    select: { status: true, shareToken: true, errorMessage: true },
  });
  if (row?.status === "FAILED") {
    return NextResponse.json(
      { ok: false, error: row.errorMessage ?? "Report generation failed." },
      { status: 500 },
    );
  }
  return NextResponse.json({
    ok: true,
    reportId,
    shareToken: row?.shareToken ?? shareToken ?? undefined,
    status: row?.status === "COMPLETE" ? ("COMPLETE" as const) : ("GENERATING" as const),
  });
}

function enqueueResponse(reportId: string, shareToken?: string | null) {
  return NextResponse.json({
    ok: true,
    reportId,
    shareToken: shareToken ?? undefined,
    status: "GENERATING" as const,
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  let client;
  try {
    client = await prisma.client.findUnique({ where: { id } });
  } catch (err) {
    return apiErrorResponse(err, "reports:generate:lookup");
  }
  if (!client || client.userId !== session.user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const guardResponse = await requireActiveSubscription(session.user.id);
  if (guardResponse) return guardResponse;
  const throttle = await enforceWizardLimits(session.user.id);
  if (throttle) return throttle;

  const formData = await req.formData().catch(() => null);
  let reportDesign;
  try { reportDesign = readReportDesignSelection(formData); }
  catch (error) { return apiErrorResponse(error, "reports:template-selection"); }
  const reportTitle = formData ? parseJsonFormField(formData, "reportTitle", reportTitleSchema) : undefined;
  const reportType = formData ? parseJsonFormField(formData, "reportType", reportTypeSchema) : undefined;
  const platformOverride = formData ? parseJsonFormField(formData, "platform", platformSchema) : undefined;

  const uploadSessionIdFromForm = formData
    ? parseJsonFormField(formData, "uploadSessionId", uploadSessionIdSchema)
    : undefined;

  const confirmedCampaignObjectives = formData
    ? parseJsonFormField(formData, "confirmedCampaignObjectives", confirmedCampaignObjectivesSchema)
    : undefined;
  if (confirmedCampaignObjectives && Object.keys(confirmedCampaignObjectives).length > 0) {
    prisma.client
      .update({
        where: { id: client.id },
        data: { campaignObjectiveCache: mergeObjectiveCache(client.campaignObjectiveCache, confirmedCampaignObjectives) },
      })
      .catch((err) => {
        console.error("[api:reports:generate] failed to update campaign objective cache:", err);
      });
  }

  if (reportType === "PREVIOUS_MONTH_SUMMARY") {
    const platform = platformOverride ?? "META";
    if (!isActiveReportPlatform(platform)) return NextResponse.json({ error: DEFERRED_LAUNCH_NOTICE, code: "REPORTING_COMING_SOON" }, { status: 503 });
    if (!client.previousMonthDataUrl) {
      return NextResponse.json({ error: "This client has no Previous Month Data on file." }, { status: 400 });
    }
    const periodRows = await resolveWeeklyPreviousMonthRows([], client, undefined);
    if (!periodRows || periodRows.length === 0) {
      return NextResponse.json({ error: "Previous Month Data has no usable rows." }, { status: 400 });
    }

    const currencySymbol = resolveReportCurrencySymbol(sourceHeaders(periodRows), periodRows, CURRENCY_SYMBOLS[client.currency]);
    const summaryEngine = createReportEngine(platform);
    const summaryData = summaryEngine.buildPreviousMonthSummary({
      accountName: client.accountName,
      currencySymbol,
      timezone: client.timezone,
      periodRows,
      platform,
    });

    summaryData.currencySymbol = currencySymbol;
    const fileName = `Previous Month Summary - ${summaryData.periodRow.fullMonthLabel}.pptx`.replace(/[\s/]/g, "_");
    const shareToken = generateShareToken();

    let summaryReport;
    try {
      const jobPayload: PreviousMonthSummaryJobPayload = {
        version: 1,
        kind: "PREVIOUS_MONTH_SUMMARY",
        userId: session.user.id,
        clientId: id,
        uploadSessionId: uploadSessionIdFromForm,
        platform,
        summaryData,
        shareToken,
      };

      summaryReport = await createReportWithinCapacity(session.user.id, {
        ...(reportDesign ? { design: reportDesign } : {}),
        data: {
          clientId: client.id,
          status: "GENERATING",
          reportType: "MONTHLY",
          platform,
          fileName,
          displayName: `Previous Month Summary — ${summaryData.periodRow.fullMonthLabel}`,
          shareToken,
          summaryJson: JSON.stringify({
            isPaused: false,
            previousMonthSummaryOnly: true,
            healthScore: summaryData.cover.healthScore,
            healthBadge: summaryData.cover.healthBadge,
            campaignCount: 0,
            adSetCount: 0,
          }),
          jobPayload: serializeReportGenerationJob(jobPayload),
        },
      });
    } catch (err) {
      return apiErrorResponse(err, "reports:generate:create-previous-month-summary");
    }

    scheduleReportGenerationJob(summaryReport.id);
    return enqueueResponse(summaryReport.id, shareToken);
  }

  const resolved = await resolveWizardMtdFromFormData(formData, { userId: session.user.id, clientId: id });
  if (!resolved.ok) {
    return NextResponse.json(resolved.body, { status: resolved.status });
  }
  const { parsed: mtdParsed, uploadSessionId, metaCampaignPeriodReach, metaAdAccountId, fileHash } = resolved.data;
  const apiCoverageError = metaApiSelectionCoverageError(formData, mtdParsed.rows, client.timezone);
  if (apiCoverageError) return NextResponse.json({ valid: false, error: apiCoverageError, errors: [{ field: "dateSelection", message: apiCoverageError }], warnings: [] }, { status: 400 });
  alignCsvReportFormData(formData, mtdParsed.rows, client.timezone);
  const platform = mtdParsed.platform;
    if (!isActiveReportPlatform(platform)) return NextResponse.json({ error: DEFERRED_LAUNCH_NOTICE, code: "REPORTING_COMING_SOON" }, { status: 503 });
  if(mtdParsed.metaReportContent?.sourceOnly && !["WEEKLY","MONTHLY","HISTORICAL"].includes(reportType ?? "WEEKLY")) return NextResponse.json({error:"Audience-only imports support Weekly and Monthly reports. For Compare or Daily, start with an unsegmented daily CSV."},{status:400});

  if (reportType === "COMPARISON") {
    const selectedCampaigns = formData ? parseJsonFormField(formData, "selectedCampaigns", selectedCampaignsSchema) : undefined;
    const periodA = formData ? parseJsonFormField(formData, "comparisonPeriodA", comparisonPeriodSchema) : undefined;
    const periodB = formData ? parseJsonFormField(formData, "comparisonPeriodB", comparisonPeriodSchema) : undefined;
    if (!periodA || !periodB) {
      return NextResponse.json({ error: "Both comparison periods are required." }, { status: 400 });
    }

    const includePreviousMonthComparison = resolveIncludePreviousMonthComparison(formData);
    const primaryBounds = computeCsvDateBounds(mtdParsed.rows);
    const supplementalRows = includePreviousMonthComparison
      ? await loadPreviousMonthDataRowsForCampaigns(client, selectedCampaigns ?? null)
      : undefined;
    const currencyCheck = detectCsvCurrency([...mtdParsed.headers, ...sourceHeaders(supplementalRows ?? [])], [...mtdParsed.rows, ...(supplementalRows ?? [])]);
    if (currencyCheck.error) return NextResponse.json({ error: currencyCheck.error }, { status: 400 });
    const supplementalBounds = supplementalRows?.length ? computeCsvDateBounds(supplementalRows) : null;
    const coverage = validateComparisonReportCoverage(
      { startIso: periodA.startIso, endIso: periodA.endIso },
      { startIso: periodB.startIso, endIso: periodB.endIso },
      primaryBounds,
      supplementalBounds,
    );
    if (!coverage.valid) {
      return NextResponse.json({ error: coverage.error ?? "Comparison periods are not covered by your CSV." }, { status: 400 });
    }

    const comparisonEngine = createReportEngine(platform);
    const comparisonData = comparisonEngine.buildComparison({
      now: csvReportNow(mtdParsed.rows, new Date(), client.timezone),
      accountName: client.accountName,
      currencySymbol: resolveReportCurrencySymbol(mtdParsed.headers, mtdParsed.rows, CURRENCY_SYMBOLS[client.currency]),
      timezone: client.timezone,
      mtdDailyRows: mtdParsed.rows,
      periodBSupplementalRows: supplementalRows,
      selectedCampaigns: selectedCampaigns ?? null,
      periodA: { startIso: periodA.startIso, endIso: periodA.endIso },
      periodB: { startIso: periodB.startIso, endIso: periodB.endIso },
      platform,
      campaignObjectives: formData ? parseJsonFormField(formData, "campaignObjectives", campaignObjectivesSchema) : undefined,
      csvHeaders: mtdParsed.headers,
      comparisonMetricKeys: formData ? parseJsonFormField(formData, "comparisonMetricKeys", comparisonMetricKeysSchema) : undefined,
    });

    const recoveryGuard = await guardReportGeneration({client,userId:session.user.id,parsed:mtdParsed,formData,sourceKey:`${id}:${fileHash ?? uploadSessionId ?? "preview"}`,candidate:{kind:"COMPARISON",data:comparisonData,periodRows: supplementalRows,}});
    if (recoveryGuard) return recoveryGuard;

    const fileName = `Comparison Report - ${comparisonData.periodALabel} vs ${comparisonData.periodBLabel}.pptx`.replace(/[\s/]/g, "_");

    let comparisonReport;
    try {
      const jobPayload: ComparisonReportJobPayload = {
        version: 1,
        kind: "COMPARISON",
        userId: session.user.id,
        clientId: id,
        uploadSessionId,
        platform,
        reportTitle,
        comparisonData,
      };

      comparisonReport = await createReportWithinCapacity(session.user.id, {
        ...(reportDesign ? { design: reportDesign } : {}),
        data: {
          clientId: client.id,
          status: "GENERATING",
          reportType: "COMPARISON",
          platform,
          fileName,
          displayName: defaultReportDisplayName(
            "COMPARISON",
            null,
            null,
            `${comparisonData.periodALabel} vs ${comparisonData.periodBLabel}`,
          ),
          summaryJson: JSON.stringify({
            isPaused: comparisonData.isPaused,
            periodALabel: comparisonData.periodALabel,
            periodBLabel: comparisonData.periodBLabel,
            campaignCount: comparisonData.campaigns.length,
          }),
          jobPayload: serializeReportGenerationJob(jobPayload),
        },
      });
    } catch (err) {
      return apiErrorResponse(err, "reports:generate:create-comparison");
    }

    return respondAfterReportGeneration(comparisonReport.id);
  }

  if (reportType === "HISTORICAL") {
    const selectedCampaigns = formData ? parseJsonFormField(formData, "selectedCampaigns", selectedCampaignsSchema) : undefined;
    const selectedMetrics = formData ? parseJsonFormField(formData, "selectedMetrics", selectedMetricsSchema) : undefined;
    const campaignObjectives = formData ? parseJsonFormField(formData, "campaignObjectives", campaignObjectivesSchema) : undefined;
    const campaignMetricOverrides = formData
      ? parseJsonFormField(formData, "campaignMetricOverrides", campaignMetricOverridesSchema)
      : undefined;
    const monthCount =
      formData ? parseJsonFormField(formData, "historicalMonthCount", historicalMonthCountSchema) : undefined;
    const resolvedMonthCount = monthCount ?? 4;
    const historicalSelection = formData ? parseJsonFormField(formData, "dateSelection", dateSelectionSchema) : undefined;
    const coverage = validateHistoricalReportInput(mtdParsed.rows, resolvedMonthCount, csvReportNow(mtdParsed.rows, new Date(), client.timezone), client.timezone, historicalSelection);
    if (!coverage.valid) {
      return NextResponse.json({ error: coverage.error ?? "CSV does not cover the selected months." }, { status: 400 });
    }

    const historicalEngine = createReportEngine(platform);
    const historicalData = historicalEngine.buildHistorical({
      now: csvReportNow(mtdParsed.rows, new Date(), client.timezone),
      accountName: client.accountName,
      currencySymbol: resolveReportCurrencySymbol(mtdParsed.headers, mtdParsed.rows, CURRENCY_SYMBOLS[client.currency]),
      timezone: client.timezone,
      monthlyBudget: client.monthlyBudget,
      mtdDailyRows: mtdParsed.rows,
      selectedCampaigns: selectedCampaigns ?? null,
      selectedAdSets: formData ? parseJsonFormField(formData, "selectedAdSets", selectedAdSetsSchema) ?? [] : [],
      selectedMetrics,
      campaignObjectives,
      campaignMetricOverrides,
      objectiveCache: parseObjectiveCache(client.campaignObjectiveCache),
      monthCount: resolvedMonthCount,
      dateSelection: historicalSelection,
      platform,
    });
    try {
    historicalData.metaContent = buildMetaContentPresentation(mtdParsed.metaReportContent,historicalData.monthRanges,selectedCampaigns??null,historicalData.currencySymbol??CURRENCY_SYMBOLS[client.currency]);
    } catch(error) { return NextResponse.json({error:error instanceof Error?error.message:"Refresh audience and creative sections."},{status:400}); }

    const recoveryGuard = await guardReportGeneration({client,userId:session.user.id,parsed:mtdParsed,formData,sourceKey:`${id}:${fileHash ?? uploadSessionId ?? "preview"}`,candidate:{kind:"HISTORICAL",data:historicalData,}});
    if (recoveryGuard) return recoveryGuard;

    const fileName = `Multi-Month Report - ${historicalData.monthsLabel}.pptx`.replace(/[\s/]/g, "_");
    const shareToken = generateShareToken();

    let historicalReport;
    try {
      const jobPayload: HistoricalReportJobPayload = {
        version: 1,
        kind: "HISTORICAL",
        userId: session.user.id,
        clientId: id,
        uploadSessionId,
        platform,
        reportTitle,
        historicalData,
        shareToken,
      };

      historicalReport = await createReportWithinCapacity(session.user.id, {
        ...(reportDesign ? { design: reportDesign } : {}),
        data: {
          clientId: client.id,
          status: "GENERATING",
          reportType: "HISTORICAL",
          platform,
          fileName,
          displayName: defaultReportDisplayName("HISTORICAL", null, null, historicalData.monthsLabel),
          shareToken,
          summaryJson: JSON.stringify({
            isPaused: historicalData.isPaused,
            monthsLabel: historicalData.monthsLabel,
            monthCount: historicalData.monthCount,
            slideCount: historicalData.slides.length,
          }),
          jobPayload: serializeReportGenerationJob(jobPayload),
        },
      });
    } catch (err) {
      return apiErrorResponse(err, "reports:generate:create-historical");
    }

    scheduleReportGenerationJob(historicalReport.id);
    return enqueueResponse(historicalReport.id, shareToken);
  }

  if (reportType === "DAY_BREAKDOWN") {
    if (platform !== "META") {
      return NextResponse.json({ error: "Daily table reports are available for Meta only in this version." }, { status: 400 });
    }

    const selectedCampaigns = formData ? parseJsonFormField(formData, "selectedCampaigns", selectedCampaignsSchema) : undefined;
    const dateSelection = formData ? parseJsonFormField(formData, "dateSelection", dateSelectionSchema) : undefined;
    const dateResolution = resolveDateSelection(mtdParsed.rows, dateSelection, new Date(), client.timezone);
    if (!dateResolution.ok || !dateResolution.weeklyRange) {
      return NextResponse.json({ error: dateResolution.error ?? "Choose a valid date range." }, { status: 400 });
    }

    const coverage = validateDayBreakdownReportInput(mtdParsed.rows, dateResolution.weeklyRange);
    if (!coverage.valid) {
      return NextResponse.json({ error: coverage.error ?? "CSV does not cover the selected dates." }, { status: 400 });
    }

    const dayBreakdownEngine = createReportEngine(platform);
    const dayBreakdownData = dayBreakdownEngine.buildDayBreakdown({
      accountName: client.accountName,
      currencySymbol: resolveReportCurrencySymbol(mtdParsed.headers, mtdParsed.rows, CURRENCY_SYMBOLS[client.currency]),
      timezone: client.timezone,
      mtdDailyRows: mtdParsed.rows,
      dateRange: dateResolution.weeklyRange,
      selectedCampaigns: selectedCampaigns ?? null,
      campaignObjectives: formData ? parseJsonFormField(formData, "campaignObjectives", campaignObjectivesSchema) : undefined,
      dailyExcludedMetricKeys: formData ? parseJsonFormField(formData, "dailyExcludedMetricKeys", dailyExcludedMetricKeysSchema) : undefined,
      dailyMetricKeys: formData ? parseJsonFormField(formData, "dailyMetricKeys", comparisonMetricKeysSchema) : undefined,
      csvHeaders: mtdParsed.headers,
      platform,
    });

    const recoveryGuard = await guardReportGeneration({client,userId:session.user.id,parsed:mtdParsed,formData,sourceKey:`${id}:${fileHash ?? uploadSessionId ?? "preview"}`,candidate:{kind:"DAY_BREAKDOWN",data:dayBreakdownData,}});
    if (recoveryGuard) return recoveryGuard;

    const fileName = `Daily Report - ${dayBreakdownData.rangeLabel}.pptx`.replace(/[\s/]/g, "_");
    const shareToken = generateShareToken();

    let dayBreakdownReport;
    try {
      const jobPayload: DayBreakdownReportJobPayload = {
        version: 1,
        kind: "DAY_BREAKDOWN",
        userId: session.user.id,
        clientId: id,
        uploadSessionId,
        platform,
        reportTitle,
        dayBreakdownData,
        shareToken,
      };

      dayBreakdownReport = await createReportWithinCapacity(session.user.id, {
        ...(reportDesign ? { design: reportDesign } : {}),
        data: {
          clientId: client.id,
          status: "GENERATING",
          reportType: "DAY_BREAKDOWN",
          platform,
          fileName,
          displayName: defaultReportDisplayName("DAY_BREAKDOWN", null, null, dayBreakdownData.rangeLabel),
          shareToken,
          summaryJson: JSON.stringify({
            isPaused: dayBreakdownData.isPaused,
            rangeLabel: dayBreakdownData.rangeLabel,
            dayCount: dayBreakdownData.dayCount,
            tableSlideCount: dailyMainTablePages(dayBreakdownData).length,
          }),
          jobPayload: serializeReportGenerationJob(jobPayload),
        },
      });
    } catch (err) {
      return apiErrorResponse(err, "reports:generate:create-day-breakdown");
    }

    scheduleReportGenerationJob(dayBreakdownReport.id);
    return enqueueResponse(dayBreakdownReport.id, shareToken);
  }

  const result = await resolveStandardReportForGenerate({
    client,
    mtdParsed,
    formData,
    platform,
    metaCampaignPeriodReachFromSession: metaCampaignPeriodReach,
    metaAdAccountIdFromSession: metaAdAccountId,
    userId: session.user.id,
    uploadSessionId,
    fileHash,
    sourceSession: resolved.data.sourceSession,
  });
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  const { data, aiCopyPrecalc } = result;

  const recoveryGuard = await guardReportGeneration({client,userId:session.user.id,parsed:mtdParsed,formData,sourceKey:`${id}:${fileHash ?? uploadSessionId ?? "preview"}`,candidate:{kind:"STANDARD",data:data,}});
  if (recoveryGuard) return recoveryGuard;

  const [weekStart, weekEnd] = data.fileDateRange.includes(" to ")
    ? data.fileDateRange.split(" to ")
    : [undefined, undefined];
  const filePrefix =
    platform === "GOOGLE"
      ? "Google Ads Report - "
      : platform === "TIKTOK"
        ? "TikTok Ads Report - "
        : "Meta Ads Report - ";
  const fileName = (data.metaContent?.title?data.metaContent.title+" - ":filePrefix) + data.fileDateRange.replace(/[\s/]/g, "_") + ".pptx";
  const shareToken = generateShareToken();

  let report;
  try {
    const automationSample = parseBooleanFormField(formData, "automationSample") === true;
    const metaHybridApiImport = parseBooleanFormField(formData, "metaHybridApiImport") === true;
    const jobPayload: StandardReportJobPayload = {
      version: 1,
      kind: "STANDARD",
      userId: session.user.id,
      clientId: id,
      uploadSessionId,
      platform,
      reportTitle,
      reportData: data,
      ...(aiCopyPrecalc && Object.keys(aiCopyPrecalc).length > 0 ? { aiCopyPrecalc } : {}),
      ...(metaHybridApiImport && platform === "META"
        ? { dataImportNote: META_HYBRID_API_CSV_IMPORT_NOTE }
        : {}),
    };

    report = await createReportWithinCapacity(session.user.id, {
      ...(reportDesign ? { design: reportDesign } : {}),
      data: {
        clientId: client.id,
        ...(automationSample ? {requiresApproval:true} : {}),
        status: "GENERATING",
        reportType: data.metaContent?.reportKind ?? data.reportType,
        platform,
        weekStart,
        weekEnd,
        fileName,
        displayName: automationSample ? `Automation sample · ${defaultReportDisplayName(data.reportType, weekStart, weekEnd)}` : data.metaContent?.title ? `${data.metaContent.title} — ${data.cover.dateRange}` : defaultReportDisplayName(data.reportType, weekStart, weekEnd),
        shareToken,
        summaryJson: JSON.stringify({
          isPaused: data.isPaused,
          healthScore: data.cover.healthScore,
          healthBadge: data.cover.healthBadge,
          campaignCount: data.campaignSlides.length,
          adSetCount: data.adSetSlides.length,
        }),
        jobPayload: serializeReportGenerationJob(jobPayload),
      },
    });
  } catch (err) {
    return apiErrorResponse(err, "reports:generate:create");
  }

  scheduleReportGenerationJob(report.id);
  return enqueueResponse(report.id, shareToken);
}

const bulkDeleteSchema = z.object({ reportIds: z.array(z.string()).min(1) });

/** Bulk-deletes reports for the report-history list's multi-select — scopes the delete to reports that both match a requested id AND belong to this client (which itself must belong to the current user), the same ownership check as the single-report DELETE route just applied to a whole set at once. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  let client;
  try {
    client = await prisma.client.findUnique({ where: { id } });
  } catch (err) {
    return apiErrorResponse(err, "reports:bulk-delete:lookup");
  }
  if (!client || client.userId !== session.user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = bulkDeleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "reportIds is required." }, { status: 400 });
  }

  try {
    const reports = await prisma.report.findMany({
      where: { id: { in: parsed.data.reportIds }, clientId: client.id },
      select: { id: true, filePath: true },
    });

    await Promise.all(reports.filter((r) => r.filePath).map((r) => deleteReportFile(r.filePath!)));
    await prisma.report.deleteMany({ where: { id: { in: reports.map((r) => r.id) } } });

    return NextResponse.json({ ok: true, deletedCount: reports.length });
  } catch (err) {
    return apiErrorResponse(err, "reports:bulk-delete");
  }
}
