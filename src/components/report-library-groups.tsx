import Link from "next/link";
import type { ReportType } from "@/generated/prisma/client";
import { ReportLibraryActions } from "./report-library-actions";
import { formatReportGeneratedAt } from "@/lib/report-list-shared";
import { defaultReportDisplayName } from "@/lib/nre/report-display-name";

type LibraryReport = {
  id: string;
  displayName: string | null;
  reportType: ReportType;
  createdAt: Date;
  weekStart: string | null;
  weekEnd: string | null;
  requiresApproval: boolean;
  approvedAt: Date | null;
  filePath: string | null;
  shareToken: string | null;
  slidesUrl: string | null;
  platform?: string;
  client: { id: string; accountName: string; timezone: string };
};

export function ReportLibraryGroups({
  reports,
  back,
}: {
  reports: LibraryReport[];
  back: string;
}) {
  const groups = new Map<
    string,
    { client: LibraryReport["client"]; reports: LibraryReport[] }
  >();
  for (const report of reports) {
    const group = groups.get(report.client.id) ?? {
      client: report.client,
      reports: [],
    };
    group.reports.push(report);
    groups.set(report.client.id, group);
  }
  return (
    <div className="nre-report-groups">
      {[...groups.values()].map(({ client, reports: rows }) => (
        <section
          key={client.id}
          className="nre-report-client-group"
          aria-labelledby={`reports-${client.id}`}
        >
          <header className="nre-report-group-heading">
            <div>
              <h2 id={`reports-${client.id}`}>{client.accountName}</h2>
              <p>
                {rows.length} report{rows.length === 1 ? "" : "s"} on this page
                · newest first
              </p>
            </div>
            <Link
              href={`/reports?client=${encodeURIComponent(client.id)}`}
              className="text-sm font-semibold text-dash-accent"
            >
              All client reports →
            </Link>
          </header>
          <div className="nre-report-group-rows">
            {rows.map((report) => {
              const pending = report.requiresApproval && !report.approvedAt;
              return (
                <article key={report.id} className="nre-report-library-card">
                  <div className="min-w-0">
                    <span className="nre-report-type-label">
                      {report.reportType === "WEBSITE"
                        ? report.platform === "SEARCH_CONSOLE"
                          ? "Search Performance"
                          : "Website Analytics"
                        : report.reportType.replaceAll("_", " ").toLowerCase()}
                    </span>
                    <h3 className="mt-1 break-words text-base font-semibold">
                      {report.displayName ??
                        defaultReportDisplayName(
                          report.reportType,
                          report.weekStart,
                          report.weekEnd,
                        )}
                    </h3>
                    <p className="mt-2 text-xs text-dash-ink-secondary">
                      <time
                        dateTime={report.createdAt.toISOString()}
                        title={client.timezone}
                      >
                        Generated{" "}
                        {formatReportGeneratedAt(
                          report.createdAt.toISOString(),
                          client.timezone,
                        )}
                      </time>{" "}
                      ·{" "}
                      <span className="nre-report-status">
                        {pending ? "Awaiting approval" : "Ready"}
                      </span>
                    </p>
                  </div>
                  <ReportLibraryActions
                    clientId={client.id}
                    reportId={report.id}
                    shareToken={pending ? null : report.shareToken}
                    pending={pending}
                    hasFile={!!report.filePath}
                    back={back}
                    slidesUrl={report.slidesUrl}
                    formatsHref={
                      report.reportType === "WEBSITE"
                        ? `/clients/${client.id}/reports/${report.id}/view?back=${encodeURIComponent(back)}`
                        : undefined
                    }
                    editable={
                      report.reportType !== "WEBSITE" &&
                      report.reportType !== "COMPARISON"
                    }
                  />
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
