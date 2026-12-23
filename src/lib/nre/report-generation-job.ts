import { resolveNotificationDestinations } from "@/lib/report-notification-destinations";
import { loadReportTemplate } from "@/lib/agency-templates/load";
import { recordQualityIncident } from "@/lib/quality-agents/incidents";
import { completeReportGeneration } from "@/lib/report-generation-events";
import { claimReportGeneration, failReportGeneration } from "@/lib/report-capacity";
/**
 * Async report generation worker — AI, render, persist run outside the
 * wizard POST so the client can poll status instead of blocking.
 *
 * GA4 website reports are intentionally excluded — they use a forked pipeline
 * (WebsiteReportData + renderWebsitePptx). See docs/ga4-reporting-architecture.md.
 */

import { prisma } from "@/lib/prisma";
import { releaseWizardUploadSession } from "@/lib/nre/wizard-upload-session";
import {
  parseReportGenerationJob,
} from "@/lib/nre/report-generation-job-payload";
import { buildShareReportData, buildDayBreakdownShareReportData, buildHistoricalShareReportData } from "@/lib/nre/share-report";
import {
  agencyNameForCoverSlide,
  shareReportExtrasFromUser,
  USER_REPORT_BRANDING_SELECT,
} from "@/lib/nre/user-report-branding";
import { generateShareToken } from "@/lib/share-token";
import { CURRENCY_SYMBOLS } from "@/lib/nre/format";
import { aiKeysFromEnv } from "@/lib/ai/client";
import { generateInsights, revalidateCachedInsights } from "@/lib/ai/generate-insights";
import { renderComparisonPptx, renderDayBreakdownPptx, renderHistoricalPptx, renderPptx } from "@/lib/pptx/render";
import { buildHistoricalAiCopyMap } from "@/lib/nre/historical-report-data";
import type { ImageAsset } from "@/lib/pptx/embed-image";
import { isLightReportTemplate } from "@/lib/pptx/templates";
import { buildShareComparisonReportData } from "@/lib/nre/share-comparison-report";
import { saveReportFile, readLogoFile } from "@/lib/storage";
import { contentTypeForLogoFormat, detectLogoFormat, extensionForLogoFormat, readLogoDimensions } from "@/lib/logo-processing";
import { notifyReportGeneratedForUser } from "@/lib/report-notifications";
import type { Client } from "@/generated/prisma/client";

export type {
  ComparisonReportJobPayload,
  DayBreakdownReportJobPayload,
  HistoricalReportJobPayload,
  PreviousMonthSummaryJobPayload,
  ReportGenerationJobPayload,
  StandardReportJobPayload,
} from "@/lib/nre/report-generation-job-payload";
export {
  parseReportGenerationJob,
  REPORT_GENERATION_JOB_VERSION,
  serializeReportGenerationJob,
} from "@/lib/nre/report-generation-job-payload";

async function loadLogoAsset(url: string | null | undefined): Promise<ImageAsset | null> {
  if (!url) return null;
  const bytes = await readLogoFile(url);
  const format = detectLogoFormat(bytes);
  if (!format) return null;
  const dimensions = readLogoDimensions(bytes, format);
  if (!dimensions) return null;
  return {
    bytes,
    widthPx: dimensions.width,
    heightPx: dimensions.height,
    extension: extensionForLogoFormat(format),
    contentType: contentTypeForLogoFormat(format),
  };
}

async function dispatchReportNotifications(params: {
  userId: string;
  integrations: { slackWebhookUrl: string | null; automationWebhookUrl: string | null } | null;
  client: Client;
  report: {
    id: string;
    shareToken: string | null;
    reportType: string;
    platform: "META" | "GOOGLE" | "TIKTOK";
    displayName: string | null;
  };
  healthScore?: number | null;
  healthBadge?: string | null;
}) {
  await notifyReportGeneratedForUser({
    userId: params.userId,
    integrationSelect: resolveNotificationDestinations(params.integrations, params.client),
    reportId: params.report.id,
    shareToken: params.report.shareToken,
    clientName: params.client.accountName,
    platform: params.report.platform,
    reportType: params.report.reportType,
    displayName: params.report.displayName,
    healthScore: params.healthScore,
    healthBadge: params.healthBadge,
  }).catch((err) => {
    console.error("[report-generation-job] notification failed:", err);
  });
}

async function cleanupUploadSession(userId: string, clientId: string, sessionId: string | undefined) {
  if (sessionId) {
    await releaseWizardUploadSession(userId, clientId, sessionId).catch(() => {});
  }
}

const markReportFailed = failReportGeneration;

export async function processReportGeneration(reportId: string): Promise<void> {
  const report = await prisma.report.findUnique({
    where: { id: reportId },
    include: { client: true },
  });
  if (!report || report.status !== "GENERATING") return;
  if (!(await claimReportGeneration(reportId))) return;

  const job = parseReportGenerationJob(report.jobPayload);
  if (!job) {
    await markReportFailed(reportId, "Report job payload is missing or invalid.");
    return;
  }

  if (job.userId !== report.client.userId || job.clientId !== report.clientId) { await markReportFailed(reportId, "Report ownership could not be verified."); return; }
  const progress = async (value: number) => {
    await prisma.report.updateMany({ where: { id: reportId, status: "GENERATING", generationProgress: { lt: value } }, data: { generationProgress: value } });
  };
  const client = report.client;
  const renderVariant=report.renderTemplateVariant??client.template;
  const userIntegrations = report.requiresApproval ? null : await prisma.user.findUnique({
    where: { id: job.userId },
    select: { slackWebhookUrl: true, automationWebhookUrl: true },
  });

  try {
    await progress(20); // Job and ownership validated: one of five completed stages.
    if (job.kind === "PREVIOUS_MONTH_SUMMARY") {
      const currencySymbol = job.summaryData.currencySymbol ?? CURRENCY_SYMBOLS[client.currency];
      const [user, clientLogo, templateBuffer] = await Promise.all([
        prisma.user.findUnique({ where: { id: job.userId }, select: USER_REPORT_BRANDING_SELECT }),
        loadLogoAsset(client.logoUrl),
        loadReportTemplate(job.platform, renderVariant,job.userId,report.agencyTemplateId),
      ]);
      await progress(40);
      const pptxBuffer = await renderPptx({
        templateBuffer,
        data: job.summaryData,
        currencySymbol,
        reportTitle: "PREVIOUS MONTH PERFORMANCE SUMMARY",
        agencyName: agencyNameForCoverSlide(user ?? {}),
        clientLogo,
        isLightTemplate: isLightReportTemplate(renderVariant),
      });

      await progress(60);

      const filePath = await saveReportFile(reportId, pptxBuffer);

      await progress(80);
      const shareData = buildShareReportData(
        job.summaryData,
        new Map(),
        new Date(),
        shareReportExtrasFromUser(user, currencySymbol),
      );

      await completeReportGeneration({
        where: { id: reportId },
        data: { status: "COMPLETE", filePath, summaryJson: JSON.stringify({ ...shareData, reportTheme: renderVariant }), jobPayload: null },
      });

      await dispatchReportNotifications({
        userId: job.userId,
        integrations: userIntegrations,
        client,
        report: {
          id: reportId,
          shareToken: job.shareToken,
          reportType: "MONTHLY",
          platform: job.platform,
          displayName: report.displayName,
        },
        healthScore: shareData.cover?.healthScore,
        healthBadge: shareData.cover?.healthBadge,
      });
      await cleanupUploadSession(job.userId, job.clientId, job.uploadSessionId);
      return;
    }

    if (job.kind === "COMPARISON") {
      const [user, clientLogo, templateBuffer] = await Promise.all([prisma.user.findUnique({ where: { id: job.userId }, select: USER_REPORT_BRANDING_SELECT }), loadLogoAsset(client.logoUrl), loadReportTemplate(job.platform, renderVariant,job.userId,report.agencyTemplateId)]);
      await progress(40);
      const pptxBuffer = await renderComparisonPptx({
        templateBuffer,
        data: job.comparisonData,
        clientLogo,
        reportTitle: job.reportTitle,
        agencyName: agencyNameForCoverSlide(user ?? {}),
        isLightTemplate: isLightReportTemplate(renderVariant),
      });

      await progress(60);

      const filePath = await saveReportFile(reportId, pptxBuffer);

      await progress(80);
      const shareToken = generateShareToken();
      const brandingExtras = shareReportExtrasFromUser(user);
      const shareData = buildShareComparisonReportData(job.comparisonData, job.platform, brandingExtras);

      await completeReportGeneration({
        where: { id: reportId },
        data: {
          status: "COMPLETE",
          filePath,
          shareToken,
          summaryJson: JSON.stringify({ ...shareData, reportTheme: renderVariant }),
          jobPayload: null,
        },
      });

      await dispatchReportNotifications({
        userId: job.userId,
        integrations: userIntegrations,
        client,
        report: {
          id: reportId,
          shareToken,
          reportType: "COMPARISON",
          platform: job.platform,
          displayName: report.displayName,
        },
      });
      await cleanupUploadSession(job.userId, job.clientId, job.uploadSessionId);
      return;
    }

    if (job.kind === "HISTORICAL") {
      const [user, clientLogo, templateBuffer] = await Promise.all([
        prisma.user.findUnique({ where: { id: job.userId }, select: USER_REPORT_BRANDING_SELECT }),
        loadLogoAsset(client.logoUrl),
        loadReportTemplate(job.platform === "TIKTOK" ? "TIKTOK" : "META",renderVariant,job.userId,report.agencyTemplateId),
      ]);
      const aiCopyMap = buildHistoricalAiCopyMap(job.historicalData.slides, job.historicalData.adSetSlides);
      await progress(40);
      const pptxBuffer = await renderHistoricalPptx({
        templateBuffer,
        data: job.historicalData,
        reportTitle: job.reportTitle,
        agencyName: agencyNameForCoverSlide(user ?? {}),
        clientLogo,
        isLightTemplate: isLightReportTemplate(renderVariant),
        aiCopyBySlideKey: aiCopyMap,
      });

      await progress(60);

      const filePath = await saveReportFile(reportId, pptxBuffer);

      await progress(80);
      const shareData = buildHistoricalShareReportData(
        job.historicalData,
        aiCopyMap,
        new Date(),
        shareReportExtrasFromUser(user),
      );
      const shareWithArchive = {
        ...shareData,
        _renderArchive: {
          historicalData: job.historicalData,
          aiCopy: Object.fromEntries(aiCopyMap),
          reportTitle: job.reportTitle,
          agencyName: agencyNameForCoverSlide(user ?? {}) ?? null,
          isLightTemplate: isLightReportTemplate(renderVariant),
        },
      };

      await completeReportGeneration({
        where: { id: reportId },
        data: { status: "COMPLETE", filePath, summaryJson: JSON.stringify({ ...shareWithArchive, reportTheme: renderVariant }), jobPayload: null },
      });

      await dispatchReportNotifications({
        userId: job.userId,
        integrations: userIntegrations,
        client,
        report: {
          id: reportId,
          shareToken: job.shareToken,
          reportType: "HISTORICAL",
          platform: job.platform === "TIKTOK" ? "TIKTOK" : "META",
          displayName: report.displayName,
        },
      });
      await cleanupUploadSession(job.userId, job.clientId, job.uploadSessionId);
      return;
    }

    if (job.kind === "DAY_BREAKDOWN") {
      const [user, clientLogo, templateBuffer] = await Promise.all([
        prisma.user.findUnique({ where: { id: job.userId }, select: USER_REPORT_BRANDING_SELECT }),
        loadLogoAsset(client.logoUrl),
        loadReportTemplate("META", renderVariant,job.userId,report.agencyTemplateId),
      ]);
      await progress(40);
      const pptxBuffer = await renderDayBreakdownPptx({
        templateBuffer,
        data: job.dayBreakdownData,
        reportTitle: job.reportTitle,
        agencyName: agencyNameForCoverSlide(user ?? {}),
        clientLogo,
        isLightTemplate: isLightReportTemplate(renderVariant),
      });

      await progress(60);

      const filePath = await saveReportFile(reportId, pptxBuffer);

      await progress(80);
      const shareData = buildDayBreakdownShareReportData(
        job.dayBreakdownData,
        new Date(),
        shareReportExtrasFromUser(user),
      );
      const shareWithArchive = {
        ...shareData,
        _renderArchive: {
          dayBreakdownData: job.dayBreakdownData,
          reportTitle: job.reportTitle,
          agencyName: agencyNameForCoverSlide(user ?? {}) ?? null,
          isLightTemplate: isLightReportTemplate(renderVariant),
        },
      };

      await completeReportGeneration({
        where: { id: reportId },
        data: { status: "COMPLETE", filePath, summaryJson: JSON.stringify({ ...shareWithArchive, reportTheme: renderVariant }), jobPayload: null },
      });

      await dispatchReportNotifications({
        userId: job.userId,
        integrations: userIntegrations,
        client,
        report: {
          id: reportId,
          shareToken: job.shareToken,
          reportType: "DAY_BREAKDOWN",
          platform: "META",
          displayName: report.displayName,
        },
      });
      await cleanupUploadSession(job.userId, job.clientId, job.uploadSessionId);
      return;
    }

    // STANDARD — Meta / Google / TikTok weekly/monthly/etc.
    const { reportData, platform, reportTitle, aiCopyPrecalc } = job;
    const currencySymbol = reportData.currencySymbol ?? CURRENCY_SYMBOLS[client.currency];

    const precalcMap =
      aiCopyPrecalc && Object.keys(aiCopyPrecalc).length > 0
        ? new Map(Object.entries(aiCopyPrecalc))
        : null;

    const [aiCopyBySlideKey, user, clientLogo, templateBuffer] = await Promise.all([
      reportData.metaContent?.includeStandard === false ? Promise.resolve(new Map()) : precalcMap ? Promise.resolve(revalidateCachedInsights(reportData, precalcMap)) : generateInsights(reportData, aiKeysFromEnv()),
      prisma.user.findUnique({ where: { id: job.userId }, select: USER_REPORT_BRANDING_SELECT }),
      loadLogoAsset(client.logoUrl),
      loadReportTemplate(platform, renderVariant,job.userId,report.agencyTemplateId),
    ]);
    await progress(40);
    const pptxBuffer = await renderPptx({
      templateBuffer,
      data: reportData,
      currencySymbol,
      aiCopyBySlideKey,
      reportTitle,
      agencyName: agencyNameForCoverSlide(user ?? {}),
      clientLogo,
      isLightTemplate: isLightReportTemplate(renderVariant),
    });

    await progress(60);

    const filePath = await saveReportFile(reportId, pptxBuffer);

    await progress(80);
    const shareData = buildShareReportData(
      reportData,
      aiCopyBySlideKey,
      new Date(),
      {
        ...shareReportExtrasFromUser(user, currencySymbol),
        ...(job.dataImportNote ? { dataImportNote: job.dataImportNote } : {}),
      },
    );
    const shareWithArchive = {
      ...shareData,
      _renderArchive: {
        reportData,
        aiCopy: Object.fromEntries(aiCopyBySlideKey),
        currencySymbol,
        isLightTemplate: isLightReportTemplate(renderVariant),
        reportTitle,
        agencyName: agencyNameForCoverSlide(user ?? {}) ?? null,
      },
    };

    await completeReportGeneration({
      where: { id: reportId },
      data: { status: "COMPLETE", filePath, summaryJson: JSON.stringify({ ...shareWithArchive, reportTheme: renderVariant }), jobPayload: null },
    });

    await dispatchReportNotifications({
      userId: job.userId,
      integrations: userIntegrations,
      client,
      report: {
        id: reportId,
        shareToken: report.shareToken,
        reportType: reportData.metaContent?.reportKind ?? reportData.reportType,
        platform,
        displayName: report.displayName,
      },
      healthScore: reportData.metaContent?.includeStandard === false ? undefined : reportData.cover.healthScore,
      healthBadge: reportData.metaContent?.includeStandard === false ? undefined : reportData.cover.healthBadge,
    });
    await cleanupUploadSession(job.userId, job.clientId, job.uploadSessionId);
  } catch (err) {
    console.error("[report-generation-job] failed:", err);
    const message = err instanceof Error ? err.message : "Report generation failed.";
    await markReportFailed(reportId, message);
    await recordQualityIncident({ userId: job.userId, contextKey: reportId, platform: job.platform, reportType: report.reportType, kind: "GENERATION_FAILURE", signalCodes: ["GENERATION_FAILED"] });
  }
}
