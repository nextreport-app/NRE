import type { Prisma } from "@/generated/prisma/client";
import { runCompassSchedules } from "@/lib/compass/schedules";
import { runCoachCaptures } from "@/lib/social/coach-capture";
import { queueCoachReminders } from "@/lib/social/coach-mailer";
import { reportSchedulerSecret } from "@/lib/report-schedules/secret";
import { retryPendingEmails } from "@/lib/email-delivery";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
import {
  enqueueDueSchedules,
  processScheduledRun,
  retryScheduledDelivery,
} from "@/lib/report-schedules/service";
export const maxDuration = 300;
export async function GET(req: Request) {
  const secret = reportSchedulerSecret();
  if (!secret)
    return NextResponse.json(
      { error: "Report scheduler authentication is not configured" },
      { status: 503 },
    );
  if (req.headers.get("authorization") !== `Bearer ${secret}`)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.REPORT_SCHEDULER_ENABLED !== "true")
    return NextResponse.json(
      { error: "Automatic report preparation is not enabled." },
      { status: 503 },
    );
  try {
    const started = Date.now();
    const enqueued = await enqueueDueSchedules();
    const eligibleRuns = (): Prisma.ScheduledReportRunWhereInput => ({
      OR: [
        { status: "SENDING" },
        {
          status: { in: ["PENDING", "PREPARING", "GENERATING"] },
          OR: [
            { leaseUntil: null },
            { leaseUntil: { lte: new Date() } },
            { report: { status: { in: ["COMPLETE", "FAILED"] } } },
          ],
        },
      ],
    });
    const pending = await prisma.scheduledReportRun.findMany({
      where: eligibleRuns(),
      select: { id: true, status: true },
      orderBy: { updatedAt: "asc" },
      take: 15,
    });
    let processed = 0;
    for (const run of pending) {
      if (Date.now() - started > 45000) break;
      if (run.status === "SENDING") await retryScheduledDelivery(run.id);
      else await processScheduledRun(run.id);
      processed++;
    }
    // Recover existing immutable delivery intents; this does not approve or
    // initiate a client send. Leave time for the function to finish cleanly.
    const emailRetries =
      Date.now() - started < 50000
        ? await retryPendingEmails(10)
        : { checked: 0, accepted: 0, failed: 0, skipped: true };
    let coachCaptures: { processed: number; captured: number } | { unavailable: true };
    let coachReminders: { checked: number; queued: number } | { unavailable: true };
    try { coachCaptures = await runCoachCaptures(); } catch { console.error("[coach:capture] Queue unavailable; retry on next tick."); coachCaptures = { unavailable: true }; }
    try { coachReminders = await queueCoachReminders(); } catch { console.error("[coach:reminders] Queue unavailable; retry on next tick."); coachReminders = { unavailable: true }; }
    let compass: Awaited<ReturnType<typeof runCompassSchedules>> | { unavailable: true } | { skipped: true };
    try { compass = Date.now()-started<90000 ? await runCompassSchedules(new Date(),{deadlineAt:started+90000}) : {skipped:true}; }
    catch { console.error("[compass:daily] Queue unavailable; retry on next tick."); compass={unavailable:true}; }
    // A healthy timer can still leave a failed draft or a delivery requiring
    // review. Count final states only for attempted runs, and measure the
    // eligible queue again without the 15-row processing limit.
    const [reportFailures, remainingRuns] = await Promise.all([
      processed ? prisma.scheduledReportRun.count({
        where: {
          id: { in: pending.slice(0, processed).map(run => run.id) },
          status: { in: ["FAILED", "REVIEW"] },
        },
      }) : 0,
      prisma.scheduledReportRun.count({ where: eligibleRuns() }),
    ]);
    await prisma.reportSchedulerState.upsert({
      where: { id: "main" },
      create: { id: "main", checkedAt: new Date() },
      update: { checkedAt: new Date() },
    });
    return NextResponse.json({
      ok: true,
      compass,
      coachCaptures,
      coachReminders,
      // The Hostinger runner checks the top-level counter, independent of tick liveness.
      failures:
        reportFailures +
        emailRetries.failed +
        Number("unavailable" in coachCaptures) +
        Number("unavailable" in coachReminders) +
        Number("unavailable" in compass) +
        ("failed" in compass ? compass.failed : 0),
      emailRetries,
      enqueued,
      processed,
      remaining: remainingRuns + ("remaining" in compass ? compass.remaining : 0),
    });
  } catch (error) {
    return apiErrorResponse(error, "cron:report-schedules");
  }
}
