import { randomUUID } from "node:crypto";
import { updateReviewReport } from "@/lib/report-schedules/review-update";
import { restoreHistoricalShareCharts } from "@/lib/nre/share-report";
import { isShareComparisonReportData } from "@/lib/nre/share-comparison-report";
import { countVisibleSlides } from "@/lib/nre/share-visibility";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import { after } from "next/server";
import { queueBlobDeletions, drainBlobDeletionQueue } from "@/lib/blob-deletion-outbox";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveReportFile, readLogoFile } from "@/lib/storage";
import { apiErrorResponse } from "@/lib/api-error";
import type { ShareVisibility } from "@/lib/nre/share-report";
import { defaultShareVisibility } from "@/lib/nre/share-report";
import { regeneratePptxFromShare, type ShareReportWithArchive } from "@/lib/nre/regenerate-report";
import { loadTemplateBufferForPlatform } from "@/lib/pptx/templates";
import { loadReportTemplate } from "@/lib/agency-templates/load";
import { detectLogoFormat, readLogoDimensions, extensionForLogoFormat, contentTypeForLogoFormat } from "@/lib/logo-processing";
import type { ImageAsset } from "@/lib/pptx/embed-image";

/** Publish regenerates PPTX from edited share data — allow extra time on serverless. */
export const maxDuration = 60;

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

const MAX_DISPLAY_NAME_LENGTH = 200;
const MAX_COPY_CHARS = 800;

const copySlideSchema = z.object({
  campaignName: z.string(),
  adSetName: z.string().optional(),
  aiSummary: z.string().max(MAX_COPY_CHARS),
  aiInsights: z.string().max(MAX_COPY_CHARS),
  metrics: z
    .array(z.object({ key: z.string(), value: z.string().max(64) }))
    .optional(),
});

const visibilitySchema = z.object({
  cover: z.boolean(),
  overview: z.boolean(),
  combinedTotal: z.boolean(),
  metricGuide: z.boolean(),
  campaigns: z.record(z.string(), z.boolean()),
  adSets: z.record(z.string(), z.boolean()),
});

const coverEditSchema = z.object({
  accountName: z.string().max(200),
  dateRange: z.string().max(200),
  healthBadge: z.string().max(200),
});

const visualSlideEditSchema = z.object({
  title: z.string().max(200).optional(),
  summaryLine: z.string().max(500).optional(),
  groupedDonutCenterLabel: z.string().max(64).optional(),
});

const chartEditSchema = z.object({
  title: z.string().max(200),
  subtitle: z.string().max(200),
  totalSpendLabel: z.string().max(64),
  footerInsight: z.string().max(500).optional(),
  visualSlide: visualSlideEditSchema.optional(),
  snapshot: z.object({
    mode: z.enum(["single", "multi"]).optional(),
    mtdSpendLabel: z.string().max(64),
    primaryResultsValue: z.string().max(64),
    primaryResultsLabel: z.string().max(64),
    primaryCprValue: z.string().max(64),
    primaryCprLabel: z.string().max(64),
    primarySpendFormatted: z.string().max(64).optional(),
    activeCampaignCount: z.number().int().min(0),
    objectivesOmittedCount: z.number().int().min(0).optional(),
    objectives: z
      .array(
        z.object({
          label: z.string().max(64),
          resultsValue: z.string().max(64),
          cprValue: z.string().max(64),
          cprLabel: z.string().max(64),
          spendFormatted: z.string().max(64),
        }),
      )
      .optional(),
  }),
  donutSegments: z.array(
    z.object({
      name: z.string().max(200),
      spendLabel: z.string().max(64),
      percentage: z.number(),
      color: z.string().max(6),
    }),
  ),
});

const tableRowEditSchema = z.object({
  monthLabel: z.string().max(64),
  spend: z.string().max(64),
  reach: z.string().max(64),
  impressions: z.string().max(64),
  ctr: z.string().max(64),
  cpc: z.string().max(64),
  resultColumns: z.array(
    z.object({
      label: z.string().max(64),
      costLabel: z.string().max(64),
      value: z.string().max(64),
      cprValue: z.string().max(64),
    }),
  ),
});

const combinedTotalEditSchema = z.object({
  periodRow: tableRowEditSchema,
  mtdRow: tableRowEditSchema,
});

const shareReviewSchema = z.object({
  target: z.enum(["browser", "all"]).optional(),
  metaPages: z.array(z.object({id:z.string().max(1000),title:z.string().min(1).max(300),note:z.string().max(3000),insight:z.string().max(3000).optional(),visible:z.boolean()})).max(500).optional(),
  publish: z.boolean().optional(),
  visibility: visibilitySchema,
  cover: coverEditSchema.optional(),
  combinedTotal: combinedTotalEditSchema.optional(),
  campaigns: z.array(copySlideSchema),
  adSets: z.array(copySlideSchema).optional(),
  chart: chartEditSchema.optional(),
});

function parseShareJson(raw: string | null): ShareReportWithArchive | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.version !== 1 || parsed.kind === "comparison" || !Array.isArray(parsed.campaigns) || !Array.isArray(parsed.adSets)) return null;
    return restoreHistoricalShareCharts(parsed as ShareReportWithArchive);
  } catch {
    return null;
  }
}

// Comparison is read-only in the review editor. Return only the metadata
// needed to resume a completed report, never its payload as an editable share.
function comparisonResume(raw: string | null) {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isShareComparisonReportData(data) || data.platform !== "META") return null;
    const { periodALabel, periodBLabel } = data;
    if (typeof periodALabel !== "string" || !periodALabel.trim() ||
        typeof periodBLabel !== "string" || !periodBLabel.trim()) return null;
    return {
      platform: data.platform,
      reportType: "COMPARISON",
      cover: { dateRange: `${periodALabel} vs ${periodBLabel}` },
    };
  } catch {
    return null;
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; reportId: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id, reportId } = await params;
    const report = await prisma.report.findUnique({ where: { id: reportId }, include: { client: true } });
    if (!report || report.client.userId !== session.user.id || report.clientId !== id) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const share = parseShareJson(report.summaryJson);
    if (!share) {
      const resume = report.status === "COMPLETE" && report.platform === "META" && report.reportType === "COMPARISON"
        ? comparisonResume(report.summaryJson) : null;
      return NextResponse.json({
        ok: true, share: null, campaigns: [], adSets: [], visibility: null,
        shareToken: report.shareToken, reportStatus: report.status, canSyncPpt: false,
        ...(resume ? { resume } : {}),
      });
    }
    const visibility = share.visibility ?? defaultShareVisibility(share);
    return NextResponse.json({
      ok: true,
      share,
      visibility,
      publishedAt: share.publishedAt ?? null,
      shareToken: report.shareToken,
      reportStatus: report.status,
      canSyncPpt: !!(share as ShareReportWithArchive)._renderArchive,
      campaigns: share.campaigns.map((c) => ({
        campaignName: c.campaignName,
        aiSummary: c.aiSummary,
        aiInsights: c.aiInsights,
        metrics: c.metrics.map((m) => ({ key: m.key, label: m.label, value: m.value })),
      })),
      adSets: share.adSets.map((c) => ({
        campaignName: c.campaignName,
        adSetName: c.adSetName,
        aiSummary: c.aiSummary,
        aiInsights: c.aiInsights,
        metrics: c.metrics.map((m) => ({ key: m.key, label: m.label, value: m.value })),
      })),
      chart: share.chart ?? null,
    });
  } catch (err) {
    return apiErrorResponse(err, "reports:copy-get");
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string; reportId: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id, reportId } = await params;
    const report = await prisma.report.findUnique({ where: { id: reportId }, include: { client: true } });
    if (!report || report.client.userId !== session.user.id || report.clientId !== id) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid body." }, { status: 400 });
    }

    if (typeof body.displayName === "string") {
      const trimmed = body.displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH);
      const updated = await updateReviewReport(report,{displayName:trimmed||null});
      return NextResponse.json({ ok: true, displayName: updated.displayName });
    }

    if (body.shareReview) {
      if (report.platform === "SEARCH_CONSOLE") return NextResponse.json({error:"Search reports are read-only here. Edit the downloaded PPTX or Google Slides copy."},{status:400});
      const parsed = shareReviewSchema.safeParse(body.shareReview);
      if (!parsed.success) {
        return NextResponse.json({ error: "shareReview is invalid." }, { status: 400 });
      }
      const share = parseShareJson(report.summaryJson);
      if (!share) {
        return NextResponse.json({ error: "This report has no live-link data to edit." }, { status: 400 });
      }

      const campaignCopy = new Map(parsed.data.campaigns.map((c) => [c.campaignName, c]));
      share.campaigns = share.campaigns.map((c) => {
        const next = campaignCopy.get(c.campaignName);
        if (!next) return c;
        let metrics = c.metrics;
        if (next.metrics?.length) {
          const byKey = new Map(next.metrics.map((m) => [m.key, m.value]));
          metrics = c.metrics.map((m) => (byKey.has(m.key) ? { ...m, value: byKey.get(m.key)! } : m));
        }
        return { ...c, aiSummary: next.aiSummary, aiInsights: next.aiInsights, metrics };
      });
      if (parsed.data.adSets) {
        share.adSets = share.adSets.map((c) => {
          const next = parsed.data.adSets!.find((a) => a.campaignName === c.campaignName && a.adSetName === c.adSetName);
          if (!next) return c;
          let metrics = c.metrics;
          if (next.metrics?.length) {
            const byKey = new Map(next.metrics.map((m) => [m.key, m.value]));
            metrics = c.metrics.map((m) => (byKey.has(m.key) ? { ...m, value: byKey.get(m.key)! } : m));
          }
          return { ...c, aiSummary: next.aiSummary, aiInsights: next.aiInsights, metrics };
        });
      }
      share.visibility = parsed.data.visibility as ShareVisibility;
      if (parsed.data.cover) {
        share.accountName = parsed.data.cover.accountName;
        share.cover = {
          ...share.cover,
          dateRange: parsed.data.cover.dateRange,
          healthBadge: parsed.data.cover.healthBadge,
          budgetSummary: "",
        };
      }
      if (parsed.data.chart && share.chart) {
        const { visualSlide: visualSlidePatch, ...chartPatch } = parsed.data.chart;
        const mergedVisualSlide =
          visualSlidePatch && share.chart.visualSlide
            ? { ...share.chart.visualSlide, ...visualSlidePatch }
            : share.chart.visualSlide;
        share.chart = {
          ...share.chart,
          ...chartPatch,
          ...(mergedVisualSlide ? { visualSlide: mergedVisualSlide } : {}),
        };
      }
      if (parsed.data.combinedTotal) {
        share.periodRow = { ...share.periodRow, ...parsed.data.combinedTotal.periodRow };
        share.mtdRow = { ...share.mtdRow, ...parsed.data.combinedTotal.mtdRow };
      }
      if(parsed.data.metaPages && share.metaContent){
        const edits=new Map(parsed.data.metaPages.map(page=>[page.id,page]));
        share.metaContent={...share.metaContent,pages:share.metaContent.pages.map(page=>{const edit=edits.get(page.id);return edit?{...page,title:edit.title,note:edit.note,insight:edit.insight??page.insight,visible:edit.visible}:page})};
      }
      if (parsed.data.publish && countVisibleSlides(share) === 0) return NextResponse.json({ error: "Keep at least one report section visible before publishing." }, { status: 400 });
      if (parsed.data.publish) {
        share.publishedAt = new Date().toISOString();
      }

      if (report.requiresApproval && (!parsed.data.publish || !share._renderArchive)) return NextResponse.json({error:"Save this draft with its PowerPoint copy before approval."},{status:409});
      const syncPpt = parsed.data.publish && (report.requiresApproval || parsed.data.target !== "browser") && !!share._renderArchive;
      let filePath = report.filePath;
      if (syncPpt) {
        const throttle = await enforceRateLimit("report-publish", session.user.id, 3, 60);
        if (throttle) return throttle;
        const variant=report.renderTemplateVariant??(share._renderArchive?.isLightTemplate===true?"LIGHT":share._renderArchive?.isLightTemplate===false?"DARK":report.client.template);
        const templateBuffer=report.agencyTemplateId?await loadReportTemplate(report.platform,variant,session.user.id,report.agencyTemplateId):await loadTemplateBufferForPlatform(report.platform,variant);
        const clientLogo = await loadLogoAsset(report.client.logoUrl);
        const pptxBuffer = await regeneratePptxFromShare(share, templateBuffer, clientLogo);
        filePath = await saveReportFile(report.requiresApproval?`${reportId}_revision_${randomUUID()}`:reportId, pptxBuffer);
      }

      await updateReviewReport(report,{
          summaryJson: JSON.stringify(share),
          ...(syncPpt && filePath ? { filePath } : {}),
          ...(syncPpt ? { slidesUrl: null } : {}),
      });

      return NextResponse.json({
        ok: true,
        publishedAt: share.publishedAt ?? null,
      });
    }

    // Legacy copy-only PATCH
    if (body.copyReview) {
      if (report.requiresApproval) return NextResponse.json({error:"Use the report editor to save the browser and PPTX copies together."},{status:409});
      const legacySchema = z.object({
        campaigns: z.array(copySlideSchema),
        adSets: z.array(copySlideSchema).optional(),
      });
      const parsed = legacySchema.safeParse(body.copyReview);
      if (!parsed.success) {
        return NextResponse.json({ error: "copyReview is invalid." }, { status: 400 });
      }
      const share = parseShareJson(report.summaryJson);
      if (!share) {
        return NextResponse.json({ error: "This report has no live-link copy to edit." }, { status: 400 });
      }
      const campaignCopy = new Map(parsed.data.campaigns.map((c) => [c.campaignName, c]));
      share.campaigns = share.campaigns.map((c) => {
        const next = campaignCopy.get(c.campaignName);
        return next ? { ...c, aiSummary: next.aiSummary, aiInsights: next.aiInsights } : c;
      });
      if (parsed.data.adSets) {
        share.adSets = share.adSets.map((c) => {
          const next = parsed.data.adSets!.find((a) => a.campaignName === c.campaignName && a.adSetName === c.adSetName);
          return next ? { ...c, aiSummary: next.aiSummary, aiInsights: next.aiInsights } : c;
        });
      }
      await updateReviewReport(report,{summaryJson:JSON.stringify(share)});
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Provide displayName or shareReview." }, { status: 400 });
  } catch (err) {
    return apiErrorResponse(err, "reports:share-review");
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; reportId: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id, reportId } = await params;
    const report = await prisma.report.findUnique({ where: { id: reportId }, include: { client: true } });
    if (!report || report.client.userId !== session.user.id || report.clientId !== id) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const activeJob = await prisma.report.count({ where: { id: reportId, status: "GENERATING", OR: [{ createdAt: { gt: new Date(Date.now() - 600000) } }, { processingStartedAt: { gt: new Date(Date.now() - 600000) } }] } });
    if (activeJob) return NextResponse.json({ error: "Wait for report generation to finish before deleting." }, { status: 409 });
    await prisma.$transaction(async tx => {
      await queueBlobDeletions(tx, [report.filePath, report.pdfPath]);
      await tx.report.delete({ where: { id: reportId } });
    });
    after(async () => { await drainBlobDeletionQueue(); });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiErrorResponse(err, "reports:delete");
  }
}
