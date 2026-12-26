import type { Client } from "@/generated/prisma/client";
import {
  createReportWithinCapacity,
  failReportGeneration,
} from "../report-capacity";
import { completeReportGeneration } from "../report-generation-events";
import { saveReportFile } from "../storage";
import { formatDateUS } from "../nre/dates";
import { PERFORMANCE_REPORT_DESIGN_VERSION } from "./design";
import { reportRange, type PerformanceReport } from "./model";
import { renderPerformancePptx } from "./pptx";

// Same output, billing and privacy contract for manual and scheduled reports.
// A unique run ID prevents duplicate reservations if two workers race.
export async function savePerformanceReport(
  userId: string,
  client: Pick<Client, "id" | "accountName" | "template">,
  data: PerformanceReport,
  draft?: { runId: string; recheck: () => Promise<void> },
) {
  data.designVersion = PERFORMANCE_REPORT_DESIGN_VERSION;
  const fileName =
    `${client.accountName} - ${data.title} - ${data.current.startIso} to ${data.current.endIso}.pptx`.replace(
      /[\\/\x00-\x1f]/g,
      "_",
    );
  const report = await createReportWithinCapacity(userId, {
    data: {
      ...(draft
        ? {
            id: "scheduled_" + draft.runId,
            requiresApproval: true,
            scheduleRunId: draft.runId,
          }
        : {}),
      clientId: client.id,
      reportType: data.source === "unified" ? "MONTHLY" : "WEBSITE",
      ...(data.source === "unified" ? { processingStartedAt: new Date() } : {}),
      platform:
        data.source === "unified"
          ? "UNIFIED"
          : data.source === "ga4"
            ? "GA4"
            : "SEARCH_CONSOLE",
      status: "GENERATING",
      displayName: `${data.title} — ${reportRange(data.current)}`,
      fileName,
      weekStart: formatDateUS(data.current.startIso),
      weekEnd: formatDateUS(data.current.endIso),
      shareToken: null,
    },
  });
  try {
    const { buffer, slideCount } = await renderPerformancePptx(
      data,
      client.template,
    );
    await draft?.recheck();
    const filePath = await saveReportFile(report.id, buffer);
    await completeReportGeneration({
      where: { id: report.id },
      data: { status: "COMPLETE", filePath, summaryJson: JSON.stringify(data) },
    });
    return {
      reportId: report.id,
      shareToken: report.shareToken,
      downloadUrl: `/api/reports/${report.id}/download`,
      slideCount,
      designVersion: PERFORMANCE_REPORT_DESIGN_VERSION,
    };
  } catch (error) {
    await failReportGeneration(
      report.id,
      "Performance report could not be generated. Please try again.",
    ).catch(() => {});
    throw error;
  }
}
