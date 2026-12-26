import { oauthAppOrigin } from "@/lib/app-base-url";
import { randomUUID } from "node:crypto";
import { queueBlobDeletions } from "@/lib/blob-deletion-outbox";
import { PERFORMANCE_REPORT_DESIGN_VERSION } from "@/lib/performance-reports/design";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
import { requireActiveSubscription } from "@/lib/subscription-guard";
import { enforceWizardLimits } from "@/lib/usage-rate-limit";
import { savePerformanceReport } from "@/lib/performance-reports/save";
import { saveReportFile } from "@/lib/storage";
import { resolveClientUser } from "@/lib/client-provider-connections";
import { monthlySnapshot } from "@/lib/performance-reports/monthly-sources";
import { monthlyRequest } from "@/lib/performance-reports/monthly";
import { performanceReportSnapshot } from "@/lib/performance-reports/snapshot";
import {
  reportRequestSchema,
  isPerformanceReport,
} from "@/lib/performance-reports/model";
import { renderPerformancePptx } from "@/lib/performance-reports/pptx";
export const maxDuration = 300;
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params,
      sp = new URL(req.url).searchParams;
    const owner = await prisma.client.findFirst({
      where: { id, userId: session.user.id },
      include: { user: true },
    });
    if (!owner)
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    const grant = await resolveClientUser(owner.user, owner),
      delivery = {
        driveConnected: !!grant.googleRefreshToken,
        folderId: owner.lastDriveFolderId,
        folderName: owner.lastDriveFolderName,
      };
    if (sp.get("reportId")) {
      const report = await prisma.report.findFirst({
        where: {
          id: sp.get("reportId")!,
          clientId: id,
          status: "COMPLETE",
          requiresApproval: false,
        },
      });
      let data: unknown = null;
      try {
        data = JSON.parse(report?.summaryJson ?? "null");
      } catch {}
      if (!report || !isPerformanceReport(data))
        return NextResponse.json(
          { error: "Report not found" },
          { status: 404 },
        );
      return NextResponse.json(
        {
          data,
          ...delivery,
          result: {
            reportId: report.id,
            shareToken: report.shareToken,
            slidesUrl: report.slidesUrl,
            designVersion: data.designVersion ?? 1,
            downloadUrl: `/api/reports/${report.id}/download`,
          },
        },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    const parsed = reportRequestSchema.safeParse({
      ...Object.fromEntries(sp),
      sections: undefined,
    });
    if (!parsed.success)
      return NextResponse.json(
        { error: "Choose a date range in Google Analytics 4 or Search Console, apply it, then create your report from that dashboard." },
        { status: 400 },
      );
    const sections =
      parsed.data.source === "ga4"
        ? ([
            "overview",
            "trend",
            "channels",
            "pageTitles",
            "pages",
            "devices",
            "countries",
          ] as const)
        : ([
            "overview",
            "trend",
            "queries",
            "pages",
            "countries",
            "devices",
          ] as const);
    const { data } = await performanceReportSnapshot(session.user.id, id, {
      ...parsed.data,
      sections: [...sections],
    });
    return NextResponse.json(
      { data, ...delivery },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiErrorResponse(e, "performance-report:preview");
  }
}
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const origin = req.headers.get("origin");
  if (origin && origin !== oauthAppOrigin(req.url))
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const guard = await requireActiveSubscription(session.user.id);
  if (guard) return guard;
  const throttle = await enforceWizardLimits(session.user.id);
  if (throttle) return throttle;
  const body = await req.json().catch(() => null);
  if (body?.action === "refreshDesign") {
    try {
      const { id } = await params;
      const existing = await prisma.report.findFirst({
        where: {
          id: typeof body.reportId === "string" ? body.reportId : "",
          clientId: id,
          status: "COMPLETE",
          requiresApproval: false,
          client: { userId: session.user.id },
        },
        include: { client: true },
      });
      let data: unknown = null;
      try {
        data = JSON.parse(existing?.summaryJson ?? "null");
      } catch {}
      if (!existing || !isPerformanceReport(data))
        return NextResponse.json(
          { error: "Report not found" },
          { status: 404 },
        );
      const refreshed = {
        ...data,
        designVersion: PERFORMANCE_REPORT_DESIGN_VERSION,
      };
      const { buffer, slideCount } = await renderPerformancePptx(
        refreshed,
        existing.client.template,
      );
      const filePath = await saveReportFile(
        `${existing.id}_design_${randomUUID()}`,
        buffer,
      );
      const saved = await prisma.$transaction(async (tx) => {
        const updated = await tx.report.updateMany({
          where: {
            id: existing.id,
            clientId: id,
            status: "COMPLETE",
            requiresApproval: false,
            summaryJson: existing.summaryJson,
            filePath: existing.filePath,
            client: { userId: session.user.id },
          },
          data: {
            filePath,
            summaryJson: JSON.stringify(refreshed),
            slidesUrl: null,
          },
        });
        await queueBlobDeletions(
          tx,
          updated.count ? [existing.filePath] : [filePath],
        );
        return updated.count;
      });
      if (!saved)
        return NextResponse.json(
          {
            error: "This report changed. Reload before refreshing its design.",
          },
          { status: 409 },
        );
      return NextResponse.json({
        reportId: existing.id,
        shareToken: existing.shareToken,
        slidesUrl: null,
        downloadUrl: `/api/reports/${existing.id}/download`,
        slideCount,
        designVersion: PERFORMANCE_REPORT_DESIGN_VERSION,
      });
    } catch (error) {
      return apiErrorResponse(error, "performance-report:refresh-design");
    }
  }
  const parsed = body?.action === "monthly" ? monthlyRequest.safeParse(body) : reportRequestSchema.safeParse(body);
  if (!parsed.success)
    return NextResponse.json(
      { error: body?.action === "monthly" ? "Review the month, sources and notes. Use short plain text without links." : "Choose valid dashboard dates and report sections." },
      { status: 400 },
    );
  // Older tabs initially selected every available section, including queries.
  if (
    "source" in parsed.data && parsed.data.source === "search-console" &&
    parsed.data.sections.includes("queries") &&
    parsed.data.confirmQuerySharing !== true
  ) {
    return NextResponse.json(
      { error: "Reload this page and select Top search queries to include them in the shared report and PPTX." },
      { status: 400 },
    );
  }
  try {
    const { id } = await params,
      { client, data } = "action" in parsed.data
        ? await monthlySnapshot(session.user.id, id, parsed.data)
        : await performanceReportSnapshot(session.user.id, id, parsed.data);
    return NextResponse.json(await savePerformanceReport(session.user.id, client, data));
  } catch (e) {
    return apiErrorResponse(e, "performance-report:generate");
  }
}
