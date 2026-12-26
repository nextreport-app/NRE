import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import { getSubscriptionStatus } from "../subscription";
import { normalizeReportRetentionDays } from "../report-retention";
import { reportApprovalDigest } from "../report-schedules/approval";
import { reportDeliverySummary } from "../report-delivery-summary";
import { isReportPublished } from "../report-publication";
import { readReportFile, saveReportFile } from "../storage";
import { queueBlobDeletions } from "../blob-deletion-outbox";
const DAY = 86400000;
export class ArchivePreparationError extends Error {}
/** Caller holds the report row lock. No storage/network work occurs in this transaction. */
export async function ensureArchiveRow(
  tx: Prisma.TransactionClient,
  reportId: string,
  userId: string,
  digest: string,
  now = new Date(),
) {
  const report = await tx.report.findFirst({
    where: { id: reportId, client: { userId } },
    include: {
      client: {
        include: {
          user: {
            select: {
              email: true,
              planId: true,
              trialEndsAt: true,
              paidThrough: true,
              emailVerified: true,
              reportRetentionDays: true,
            },
          },
        },
      },
    },
  });
  if (!report) throw new ServiceError("Not found", 404);
  if (
    report.status !== "COMPLETE" ||
    !report.filePath ||
    !isReportPublished(report)
  )
    throw new ServiceError(
      "Review a completed, published report before preserving it.",
      409,
    );
  if (reportApprovalDigest(report) !== digest)
    throw new ServiceError(
      "The report changed. Review it again before preserving this version.",
      409,
    );
  const user = report.client.user,
    retentionDays = normalizeReportRetentionDays(
      user.reportRetentionDays,
      getSubscriptionStatus(user).planId,
    );
  let versionKey = createHash("sha256")
    .update(JSON.stringify([report.clientId, reportId, digest, retentionDays]))
    .digest("hex");
  let existing = await tx.reportArchive.findUnique({ where: { versionKey } });
  // Never revive a revoked recipient URL when the owner reviews and sends again.
  // The report row lock serializes reserving another copy of this revision.
  if (existing && (existing.revokedAt || existing.expiresAt <= now)) {
    existing = await tx.reportArchive.findFirst({
      where: {
        originalReportId: reportId,
        clientId: report.clientId,
        reportDigest: digest,
        retentionDays,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { id: "desc" },
    });
    if (!existing)
      versionKey = createHash("sha256").update(versionKey + ":" + randomUUID()).digest("hex");
  }
  const protectedUntil = new Date(now.getTime() + DAY);
  if (existing)
    return tx.reportArchive.update({
      where: { id: existing.id },
      data: { protectedUntil },
    });
  return tx.reportArchive.create({
    data: {
      versionKey,
      publicToken: randomUUID(),
      clientId: report.clientId,
      reportId,
      originalReportId: reportId,
      reportDigest: digest,
      sourceFilePath: report.filePath,
      fileName: report.fileName ?? "Report.pptx",
      summaryJson: report.summaryJson,
      displayName: report.displayName,
      reportPlatform: report.platform,
      reportType: report.reportType,
      clientName: report.client.accountName,
      currency: report.client.currency,
      timezone: report.client.timezone,
      periodLabel: reportDeliverySummary(report).dateRange,
      retentionDays,
      expiresAt: new Date(now.getTime() + retentionDays * DAY),
      protectedUntil,
    },
  });
}
/** Make a private, immutable copy before contacting the email provider. Same-version resends reuse it. */
export async function prepareArchiveFile(
  archiveId: string,
  now = new Date(),
): Promise<Buffer> {
  const row = await prisma.reportArchive.findUnique({
    where: { id: archiveId },
  });
  if (!row)
    throw new ArchivePreparationError(
      "This preserved copy is no longer available. Prepare a new email after reviewing the report.",
    );
  if (row.filePath) {
    let bytes: Buffer;
    try {
      bytes = await readReportFile(row.filePath, 50 * 1024 * 1024);
    } catch {
      throw new ArchivePreparationError(
        "The preserved file could not be read yet. Retry this same email; delivery was not attempted.",
      );
    }
    if (createHash("sha256").update(bytes).digest("hex") !== row.fileSha256)
      throw new ArchivePreparationError(
        "The preserved file could not be verified. Delivery was not attempted.",
      );
    return bytes;
  }
  const token = randomUUID(),
    claimed = await prisma.reportArchive.updateMany({
      where: {
        id: archiveId,
        filePath: null,
        OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
      },
      data: {
        leaseToken: token,
        leaseUntil: new Date(now.getTime() + 10 * 60_000),
      },
    });
  if (!claimed.count)
    throw new ArchivePreparationError(
      "This report copy is being preserved. Retry this same email shortly.",
    );
  let path: string | undefined;
  try {
    const bytes = await readReportFile(row.sourceFilePath, 50 * 1024 * 1024);
    if (bytes.length > 50 * 1024 * 1024)
      throw new ArchivePreparationError(
        "This report is too large to preserve. Contact support before sending it.",
      );
    const sha = createHash("sha256").update(bytes).digest("hex");
    path = await saveReportFile(`preserved_${row.id}`, bytes);
    const saved = await prisma.reportArchive.updateMany({
      where: { id: row.id, filePath: null, leaseToken: token },
      data: {
        filePath: path,
        fileSha256: sha,
        leaseToken: null,
        leaseUntil: null,
      },
    });
    if (!saved.count) {
      await prisma.$transaction((tx) => queueBlobDeletions(tx, [path]));
      path = undefined;
      throw new ArchivePreparationError(
        "Preserving this copy was interrupted. Retry the same email.",
      );
    }
    return bytes;
  } catch (e) {
    if (path) await prisma.$transaction((tx) => queueBlobDeletions(tx, [path]));
    await prisma.reportArchive
      .updateMany({
        where: { id: row.id, leaseToken: token },
        data: { leaseToken: null, leaseUntil: null },
      })
      .catch(() => {});
    if (e instanceof Error && e.message === "Report file exceeds allowed size.")
      throw new ArchivePreparationError(
        "This PowerPoint exceeds the 50 MB preservation limit. Contact support before sending it.",
      );
    throw e instanceof ArchivePreparationError
      ? e
      : new ArchivePreparationError(
          "The report copy could not be preserved yet. Retry this same email; delivery was not attempted.",
        );
  }
}
/** The owner already approved publication. A lost provider response must not leave an emailed link broken. */
export async function publishArchiveForDelivery(
  id: string,
  key: string,
  claimTime: Date,
  now = new Date(),
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT key FROM "EmailDelivery" WHERE key=${key} FOR UPDATE`;
    const delivery = await tx.emailDelivery.findUnique({ where: { key } });
    if (
      !delivery ||
      delivery.archiveId !== id ||
      delivery.status !== "SENDING" ||
      delivery.lastAttemptAt?.getTime() !== claimTime.getTime()
    )
      throw new ArchivePreparationError(
        "This delivery claim changed. Retry the same email to verify its current state.",
      );
    await tx.$queryRaw`SELECT id FROM "ReportArchive" WHERE id=${id} FOR UPDATE`;
    const row = await tx.reportArchive.findUnique({ where: { id } });
    if (!row?.filePath || row.revokedAt)
      throw new ArchivePreparationError(
        "The preserved copy is unavailable or its shared link is disabled. Review it before retrying.",
      );
    const firstAt = delivery.archivePreparedAt ?? now;
    if (!delivery.archivePreparedAt)
      await tx.emailDelivery.update({
        where: { key },
        data: { archivePreparedAt: firstAt },
      });
    await tx.reportArchive.update({
      where: { id },
      data: {
        availableAt: row.availableAt ?? now,
        expiresAt: new Date(
          Math.max(
            row.expiresAt.getTime(),
            firstAt.getTime() + row.retentionDays * DAY,
          ),
        ),
      },
    });
  });
}
export async function archiveAccepted(
  tx: Prisma.TransactionClient,
  id: string,
  acceptedAt: Date,
) {
  const row = await tx.reportArchive.findUnique({ where: { id } });
  if (!row?.filePath) return;
  await tx.reportArchive.update({
    where: { id },
    data: {
      availableAt: row.availableAt ?? acceptedAt,
      sentAt: acceptedAt,
      sendCount: { increment: 1 },
      expiresAt: new Date(
        Math.max(
          row.expiresAt.getTime(),
          acceptedAt.getTime() + row.retentionDays * DAY,
        ),
      ),
    },
  });
}
export async function preserveReviewedReport(
  reportId: string,
  userId: string,
  digest: string,
) {
  const archive = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Report" WHERE id=${reportId} FOR UPDATE`;
    return ensureArchiveRow(tx, reportId, userId, digest);
  });
  try {
    await prepareArchiveFile(archive.id);
  } catch (e) {
    if (e instanceof ArchivePreparationError)
      throw new ServiceError(e.message, 503);
    throw e;
  }
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "ReportArchive" WHERE id=${archive.id} FOR UPDATE`;
    const owned = await tx.reportArchive.findFirst({
      where: { id: archive.id, client: { userId } },
    });
    if (!owned?.filePath) throw new ServiceError("Not found", 404);
    const now = new Date();
    // Idempotent preserve clicks do not silently extend retention forever.
    if (!owned.availableAt || owned.expiresAt <= now)
      await tx.reportArchive.update({
        where: { id: owned.id },
        data: {
          availableAt: now,
          expiresAt: new Date(now.getTime() + owned.retentionDays * DAY),
        },
      });
    return {
      id: owned.id,
      expiresAt: (!owned.availableAt || owned.expiresAt <= now
        ? new Date(now.getTime() + owned.retentionDays * DAY)
        : owned.expiresAt
      ).toISOString(),
    };
  });
}
export async function activeArchiveByToken(token: string, now = new Date()) {
  if (!/^[a-f0-9-]{36}$/.test(token)) return null;
  return prisma.reportArchive.findFirst({
    where: {
      publicToken: token,
      availableAt: { not: null },
      expiresAt: { gt: now },
      revokedAt: null,
      filePath: { not: null },
    },
  });
}
export async function ownedArchive(
  id: string,
  userId: string,
  now = new Date(),
) {
  return prisma.reportArchive.findFirst({
    where: {
      id,
      client: { userId },
      availableAt: { not: null },
      expiresAt: { gt: now },
      filePath: { not: null },
    },
    include: { _count: { select: { deliveries: true } } },
  });
}
/** Expired/revoked links stop working immediately; physical deletion uses the existing durable outbox. */
export async function purgeExpiredArchives(now = new Date(), userId?: string) {
  let count = 0;
  for (;;) {
    const removed = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { id: string; filePath: string | null }[]
      >`SELECT a.id,a."filePath" FROM "ReportArchive" a
WHERE a."protectedUntil" < ${now} AND (a."expiresAt" < ${now} OR a."availableAt" IS NULL)
AND (a."leaseUntil" IS NULL OR a."leaseUntil" < ${now})
AND (${userId ?? null}::text IS NULL OR a."clientId" IN (SELECT id FROM "Client" WHERE "userId"=${userId ?? null}))
AND NOT EXISTS (SELECT 1 FROM "EmailDelivery" e WHERE e."archiveId"=a.id AND e.status IN ('PENDING','SENDING','REVIEW') AND COALESCE(e."archivePreparedAt",e."createdAt") + a."retentionDays" * interval '1 day' > ${now})
ORDER BY a."expiresAt" LIMIT 50 FOR UPDATE OF a SKIP LOCKED`;
      if (!rows.length) return 0;
      await queueBlobDeletions(
        tx,
        rows.map((r) => r.filePath),
      );
      await tx.reportArchive.deleteMany({
        where: { id: { in: rows.map((r) => r.id) } },
      });
      return rows.length;
    });
    count += removed;
    if (removed < 50) break;
  }
  return count;
}
