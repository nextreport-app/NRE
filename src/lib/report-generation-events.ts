import { queueBlobDeletions } from "./blob-deletion-outbox";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "./prisma";
import { getSubscriptionStatus } from "./subscription";
import { ServiceError } from "./service-error";
export async function recordGenerationOutcome(
  tx: Prisma.TransactionClient,
  reportId: string,
  outcome: "COMPLETE" | "FAILED",
  occurredAt = new Date(),
) {
  const report = await tx.report.findUniqueOrThrow({
    where: { id: reportId },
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
            },
          },
        },
      },
    },
  });
  const status = getSubscriptionStatus(report.client.user);
  await tx.reportGenerationEvent.upsert({
    where: { reportId_outcome: { reportId, outcome } },
    create: {
      id: `${reportId}:${outcome}`,
      reportId,
      userId: report.client.userId,
      clientId: report.clientId,
      platform: report.platform,
      reportType: report.reportType,
      planId: status.isAdminOverride ? "admin" : status.planId,
      outcome,
      occurredAt,
    },
    update: {},
  });
}
/** The report and its completion receipt commit together; edits/deletions cannot change daily counts. */
export async function completeReportGeneration(args: {
  where: { id: string };
  data: Prisma.ReportUpdateInput;
}) {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Report" WHERE id=${args.where.id} FOR UPDATE`;
      const previous = await tx.report.findUniqueOrThrow({ where: args.where });
      if (previous.status === "COMPLETE") {
        if (
          typeof args.data.filePath === "string" &&
          previous.filePath !== args.data.filePath
        )
          await queueBlobDeletions(tx, [args.data.filePath]);
        return previous;
      }
      if (previous.status === "FAILED") {
        throw new ServiceError("This generation has already failed. Start a new report to try again.", 409);
      }
      const now = new Date();
      // The row claim serializes concurrent completions and remains after receipts
      // expire. A database trigger updates the account summary on this first stamp,
      // including completions from an older app instance during deployment.
      await tx.report.updateMany({
        where: { id: previous.id, completedAt: null },
        data: { completedAt: now },
      });
      const report = await tx.report.update({
        where: args.where,
        data: {
          ...args.data,
          status: "COMPLETE",
          generationProgress: 100,
          completedAt: undefined,
        },
      });

      await recordGenerationOutcome(tx, report.id, "COMPLETE", now);
      if (
        typeof args.data.filePath === "string" &&
        previous.filePath &&
        previous.filePath !== args.data.filePath
      )
        await queueBlobDeletions(tx, [previous.filePath]);
      return report;
    });
  } catch (error) {
    // Outbox draining independently protects live report references if a commit outcome was ambiguous.
    if (typeof args.data.filePath === "string")
      await queueBlobDeletions(prisma, [args.data.filePath]).catch(() => {});
    throw error;
  }
}
