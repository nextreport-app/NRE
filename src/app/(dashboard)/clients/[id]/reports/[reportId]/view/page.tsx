import { cache } from "react";
import { performanceTitle } from "@/lib/performance-reports/titles";
import { ReportAccess } from "@/components/report-access";
import { ReportSendPanel } from "@/components/report-send-panel";
import { isPerformanceReport } from "@/lib/performance-reports/model";
import { PerformanceReportView } from "@/components/performance-report-view";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { reportReturnHref } from "@/lib/report-workflow";
import { ShareReportView } from "@/components/share-report-view";
import { ShareWebsiteReportView } from "@/components/share-website-report-view";
import { ShareComparisonReportView } from "@/components/share-comparison-report-view";
import {
  restoreHistoricalShareCharts,
  type ShareReportData,
} from "@/lib/nre/share-report";
import { isShareWebsiteReportData } from "@/lib/nre/share-website-report";
import { isShareComparisonReportData } from "@/lib/nre/share-comparison-report";
const ownedReport = cache(async (id: string, reportId: string) => {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const report = await prisma.report.findUnique({
    where: { id: reportId, clientId: id, client: { userId: session.user.id } },
    include: { client: true },
  });
  if (
    !report ||
    report.clientId !== id ||
    report.client.userId !== session.user.id
  )
    return null;
  return report;
});
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; reportId: string }>;
}) {
  const { id, reportId } = await params;
  const report = await ownedReport(id, reportId);
  const draft = report?.requiresApproval && !report.approvedAt;
  const label = draft ? "Review draft" : "Report preview";
  return {
    title:
      report && ["GA4", "SEARCH_CONSOLE", "UNIFIED"].includes(report.platform)
        ? performanceTitle(report.platform) +
          " · " +
          (draft ? "Review draft" : "Preview")
        : label,
    description: draft
      ? "Review the private draft and its recipients before approval."
      : "Preview the saved report and download the PowerPoint.",
  };
}

export default async function ReportPreview({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; reportId: string }>;
  searchParams: Promise<{ back?: string }>;
}) {
  const { id, reportId } = await params;
  const report = await ownedReport(id, reportId);
  if (!report) notFound();
  const back = reportReturnHref((await searchParams).back, id),
    pending = report.requiresApproval && !report.approvedAt;
  let data: unknown = null;
  try {
    data = report.summaryJson ? JSON.parse(report.summaryJson) : null;
  } catch {}
  const context = {
    coverAsSection: true,
    clientCurrency: report.client.currency,
    clientTimezone: report.client.timezone,
  };
  const preview =
    report.status !== "COMPLETE" ? null : isPerformanceReport(data) ? (
      <PerformanceReportView data={data} coverAsSection />
    ) : isShareWebsiteReportData(data) ? (
      <ShareWebsiteReportView data={data} {...context} />
    ) : isShareComparisonReportData(data) ? (
      <ShareComparisonReportView data={data} {...context} />
    ) : data &&
      typeof data === "object" &&
      "version" in data &&
      data.version === 1 &&
      "campaigns" in data &&
      Array.isArray(data.campaigns) ? (
      <ShareReportView
        data={restoreHistoricalShareCharts(data as ShareReportData)}
        {...context}
        mode="preview"
      />
    ) : null;
  return (
    <div className="nre-report-preview space-y-5 [overflow-wrap:anywhere]">
      <div className="nre-report-preview-toolbar">
        <Link href={back}>
          {back === "/reports" || back.includes("tab=todo")
            ? "← Back to Report Desk"
            : back.includes("tab=scheduled")
              ? "← Back to Review drafts"
              : back.includes("/schedules") || back.includes("tab=automation")
                ? "← Back to Automate reports"
                : back.startsWith("/clients/")
                  ? "← Back to client reports"
                  : "← Back to report library"}
        </Link>
        <h1>
          {pending ? "Review draft" : "Report preview"} ·{" "}
          {report.client.accountName}
        </h1>
        {pending && (
          <p>
            Private draft · Previewing this report leaves it unapproved and
            unsent.
          </p>
        )}
        {!report.requiresApproval && isPerformanceReport(data) && (
          <Link
            className="nre-report-action-primary"
            href={`/clients/${id}/reports/performance/new?reportId=${encodeURIComponent(reportId)}`}
          >
            Report formats &amp; design →
          </Link>
        )}
        {report.status === "COMPLETE" && report.filePath && (
          <a
            href={`/api/reports/${reportId}/download`}
            className="nre-report-action-secondary"
          >
            Download PPTX
          </a>
        )}
      </div>
      {report.requiresApproval && (
        <Link
          className="nre-report-action-primary"
          href={`/reports?tab=scheduled&client=${encodeURIComponent(id)}`}
        >
          {pending
            ? "Review draft and recipients"
            : "Review and send approved report"}{" "}
          →
        </Link>
      )}
      {report.status === "COMPLETE" && <ReportAccess reportId={report.id} />}
      {!report.requiresApproval && report.status === "COMPLETE" && (
        <ReportSendPanel key={report.id} reportId={report.id} />
      )}
      {preview ?? (
        <section className="rounded-xl border border-dash-border bg-dash-card p-5">
          <p>A browser preview is unavailable for this report.</p>
          {report.status === "COMPLETE" && report.filePath && (
            <p>Use Download PPTX to open the report in PowerPoint.</p>
          )}
        </section>
      )}
    </div>
  );
}
