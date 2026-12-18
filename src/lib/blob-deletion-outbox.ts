import type { Prisma } from "@/generated/prisma/client";
import { del } from "@vercel/blob";
import { prisma } from "./prisma";
export async function queueBlobDeletions(
  tx: Prisma.TransactionClient,
  urls: (string | null | undefined)[],
) {
  const unique = [...new Set(urls.filter((url): url is string => !!url))];
  if (unique.length)
    await tx.blobDeletion.createMany({
      data: unique.map((url) => ({ url })),
      skipDuplicates: true,
    });
}
/** Successful deletes are removed; failures remain durable for the next cron run. */
export async function drainBlobDeletionQueue(limit = 50): Promise<number> {
  const batch = await prisma.blobDeletion.findMany({
    take: limit,
    orderBy: { createdAt: "asc" },
  });
  if (!batch.length) return 0;
  const now = new Date(),
    urls = batch.map((r) => r.url);
  const liveReports = await prisma.report.findMany({
    where: { OR: [{ filePath: { in: urls } }, { pdfPath: { in: urls } }] },
    select: { filePath: true, pdfPath: true },
  });
  const liveUrls = liveReports
    .flatMap((r) => [r.filePath, r.pdfPath])
    .filter((u): u is string => !!u);
  const held = await prisma.reportArchive.findMany({
    where: {
      filePath: null,
      sourceFilePath: { in: urls },
      OR: [{ protectedUntil: { gt: now } }, { leaseUntil: { gt: now } }],
    },
    select: { sourceFilePath: true },
  });
  const protectedUrls = new Set([
      ...liveUrls,
      ...held.map((r) => r.sourceFilePath),
    ]),
    deletable = batch.filter((r) => !protectedUrls.has(r.url));
  if (!deletable.length) return 0;
  try {
    await del(deletable.map((item) => item.url));
    await prisma.blobDeletion.deleteMany({
      where: { url: { in: deletable.map((item) => item.url) } },
    });
    return deletable.length;
  } catch (err) {
    console.error("[blob-deletion] retry retained", err);
    return 0;
  }
}
