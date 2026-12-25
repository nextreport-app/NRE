import {ReportSendPanel} from "@/components/report-send-panel";
import {isPerformanceReport} from "@/lib/performance-reports/model";
import {PerformanceReportView} from "@/components/performance-report-view";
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
export const metadata = {
  title: "Report preview",
  description: "Review the completed report before sharing it with your client.",
};

export default async function ReportPreview({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; reportId: string }>;
  searchParams: Promise<{ back?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { id, reportId } = await params;
  const report = await prisma.report.findUnique({
    where: { id: reportId },
    include: { client: true },
  });
  if (
    !report ||
    report.clientId !== id ||
    report.client.userId !== session.user.id
  )
    notFound();
  const back = reportReturnHref((await searchParams).back, id),
    pending = report.requiresApproval && !report.approvedAt;
  let data: unknown = null;
  try {
    data = report.summaryJson ? JSON.parse(report.summaryJson) : null;
  } catch {}
  const context = {
    clientCurrency: report.client.currency,
    clientTimezone: report.client.timezone,
  };
  const preview =
    report.status !== "COMPLETE" ? null : isPerformanceReport(data) ? <PerformanceReportView data={data}/> : isShareWebsiteReportData(data) ? (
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
    <div className="nre-report-preview space-y-5">
      <div className="nre-report-preview-toolbar">
        <Link href={back}>
          {back === "/reports" || back.includes("tab=todo") ? "← Back to To send" : back.includes("tab=scheduled")
            ? "← Back to scheduled reports"
            : (back.includes("/schedules") || back.includes("tab=automation"))
              ? "← Back to automation"
              : back.startsWith("/clients/")
                ? "← Back to client reports"
                : "← Back to report library"}
        </Link>
        <h1>
          {pending ? "Review draft" : "View report"} ·{" "}
          {report.client.accountName}
        </h1>
        {pending && (
          <p>
            Private draft · Read-only preview. Opening this report does not
            approve or send it.
          </p>
        )}
        {isPerformanceReport(data)&&<Link className="nre-report-action-primary" href={`/clients/${id}/reports/performance/new?reportId=${encodeURIComponent(reportId)}`}>Report formats &amp; design →</Link>}
        {report.status === "COMPLETE" && report.filePath && (
          <a
            href={`/api/reports/${reportId}/download`}
            className="nre-report-action-secondary"
          >
            Download PPTX
          </a>
        )}
      </div>
      {report.requiresApproval && <Link className="nre-report-action-primary" href={`/reports?tab=scheduled&client=${encodeURIComponent(id)}`}>{pending?"Review and approve this draft":"Review & send approved report"} →</Link>}
      {!report.requiresApproval && report.status === "COMPLETE" && report.shareToken && <ReportSendPanel key={report.id} reportId={report.id}/>}
      {preview ?? (
        <section className="rounded-xl border border-dash-border bg-dash-card p-5">
          <p>A browser preview is unavailable for this report.</p>
          {isPerformanceReport(data)&&<Link className="nre-report-action-primary" href={`/clients/${id}/reports/performance/new?reportId=${encodeURIComponent(reportId)}`}>Report formats &amp; design →</Link>}
        {report.status === "COMPLETE" && report.filePath && (
            <p>Use Download PPTX to open the report in PowerPoint.</p>
          )}
        </section>
      )}
    </div>
  );
}
