import {purgeExpiredArchives} from "@/lib/report-archives/service";
import { drainBlobDeletionQueue } from "@/lib/blob-deletion-outbox";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { purgeExpiredReports } from "@/lib/report-retention";
import { retryStuckReportGenerations } from "@/lib/nre/retry-stuck-report-generations";
import { purgeAllEphemeralWizardBlobs, purgeStaleWizardBlobs } from "@/lib/wizard-storage-cleanup";

/** Daily cron — report retention, stuck-job retry, and stale wizard blob cleanup. Requires CRON_SECRET bearer token. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  }

  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await prisma.verificationToken.deleteMany({ where: { expires: { lt: new Date() } } });
  await prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.usageBucket.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.reportGenerationEvent.deleteMany({ where: { occurredAt: { lt: new Date(Date.now()-90*86400000) } } });
  await prisma.reportQualityIncident.updateMany({ where: { lastSeenAt: { lt: new Date(Date.now()-7*86400000) }, diagnosticsJson: { not: null } }, data: { diagnosticsJson: null } });
  await prisma.reportQualityIncident.deleteMany({ where: { lastSeenAt: { lt: new Date(Date.now()-90*86400000) } } });
  // Keep deduplication tombstones, but remove accepted email bodies and cancelled Compass bodies after 30 days.
  await prisma.emailDelivery.updateMany({ where: { payloadJson: { not: "{}" }, OR: [{ status: "ACCEPTED", acceptedAt: { lt: new Date(Date.now()-30*86400000) } }, {kind:"COMPASS_DAILY",status:"CANCELLED",createdAt:{lt:new Date(Date.now()-30*86400000)}}] }, data: { payloadJson: "{}" } });
  const url = new URL(request.url);
  const wizardPurge = url.searchParams.get("wizardPurge");

  const [deleted, retriedStuck, wizardBlobs] = await Promise.all([
    purgeExpiredReports(),
    retryStuckReportGenerations(),
    wizardPurge === "all"
      ? purgeAllEphemeralWizardBlobs()
      : purgeStaleWizardBlobs(),
  ]);
  const deletedArchives=await purgeExpiredArchives();
  const deletedBlobs = await drainBlobDeletionQueue(500);
  return NextResponse.json({
    ok: true,
    deletedBlobs,
    deletedArchives,
    deleted,
    retriedStuck,
    wizardBlobs,
    wizardPurge: wizardPurge === "all" ? "all" : "stale",
  });
}
