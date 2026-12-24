/**
 * Re-dispatch reports stuck in GENERATING — safety net when the async worker
 * times out or the dispatch fetch fails. Called from daily cleanup or recovery.
 */

import { prisma } from "@/lib/prisma";
import { GENERATION_LEASE_MS } from "@/lib/launch-limits";
import { abandonedWebsiteFilter, failReportGeneration } from "@/lib/report-capacity";
import { dispatchReportGenerationJob } from "@/lib/nre/dispatch-report-generation-job";

export const STUCK_REPORT_AFTER_MS = GENERATION_LEASE_MS;

export async function retryStuckReportGenerations(limit = 20): Promise<number> {
  const cutoff = new Date(Date.now() - STUCK_REPORT_AFTER_MS);
  // Allow at least an hour of inactivity for synchronous, non-resumable reports.
  // Reconcile these separately so they never consume a queued worker's retry slot.
  const abandonedBefore = new Date(Date.now() - Math.max(3600000, GENERATION_LEASE_MS));
  const abandoned = await prisma.report.findMany({
    where: abandonedWebsiteFilter(abandonedBefore),
    select: { id: true },
    orderBy: { updatedAt: "asc" },
    take: limit,
  });
  for (const report of abandoned) {
    await failReportGeneration(
      report.id,
      "Website report generation was interrupted. Please start a new report.",
      abandonedBefore,
    );
  }
  if (abandoned.length)
    console.warn("[report-recovery] Interrupted website reports checked:", abandoned.length);

  const stuck = await prisma.report.findMany({
    where: {
      status: "GENERATING",
      jobPayload: { not: null },
      updatedAt: { lt: cutoff },
    },
    select: { id: true },
    take: limit,
  });

  for (const report of stuck) {
    await dispatchReportGenerationJob(report.id);
  }

  return stuck.length;
}
