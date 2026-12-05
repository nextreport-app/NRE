import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isCronBearerAuthorized } from "@/lib/internal-cron-auth";
import { ServiceError } from "@/lib/service-error";
import { syncCrm } from "@/lib/crm-sync/service";
export const maxDuration = 300;
export async function GET(req: Request) {
  if (!isCronBearerAuthorized(req))
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const started = Date.now();
  let synced = 0,
    failed = 0;
  const sources = await prisma.crmSource.findMany({
    where: {
      autoSync: true,
      configJson: { not: null },
      OR: [
        { lastAttemptAt: null },
        { lastAttemptAt: { lte: new Date(Date.now() - 20 * 3600000) } },
      ],
    },
    include: { client: { select: { userId: true } } },
    orderBy: { lastAttemptAt: { sort: "asc", nulls: "first" } },
    take: 10,
  });
  for (const source of sources) {
    if (Date.now() - started > 140000) break;
    try {
      await syncCrm(source.clientId, source.client.userId, source.version);
      synced++;
    } catch (error) {
      if (error instanceof ServiceError && error.status === 403)
        await prisma.crmSource.updateMany({
          where: {
            id: source.id,
            version: source.version,
            client: { userId: source.client.userId },
          },
          data: {
            lastAttemptAt: new Date(),
            lastError: "Scheduled CRM sync requires a verified active account.",
          },
        });
      failed++;
    }
  }
  return NextResponse.json(
    { synced, failed, remaining: sources.length - synced - failed },
    { headers: { "Cache-Control": "no-store" } },
  );
}
