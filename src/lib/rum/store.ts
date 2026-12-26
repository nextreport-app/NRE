import { Prisma } from "@/generated/prisma/client";
import { currentDeployment } from "@/lib/deployment-runtime";
import { prisma } from "@/lib/prisma";
import { countReadings, DAY, dayKey, PREFIX, summarize, utcDay, type Counter, type Filter, type Observation } from "./histograms";

export const receivingRelease = currentDeployment().revision?.slice(0, 8) ?? "unknown";

export async function persist(rows: Map<string, Counter>) {
  if (!rows.size) return;
  // Consistent lock order for concurrent batches from different workers.
  const values = Array.from(rows.keys()).sort().map(key => {
    const row = rows.get(key)!;
    return Prisma.sql`(${key}, ${row.hits}, ${row.expiresAt})`;
  });
  await prisma.$executeRaw`
    INSERT INTO "UsageBucket" ("key", "hits", "expiresAt") VALUES ${Prisma.join(values)}
    ON CONFLICT ("key") DO UPDATE SET "hits" = "UsageBucket"."hits" + EXCLUDED."hits"`;
}

export function recordBrowser(sample: Observation) {
  const rows = new Map<string, Counter>();
  countReadings(rows, sample, receivingRelease, Date.now());
  return persist(rows);
}

export async function loadSummary(filter: Filter, now = Date.now()) {
  // A bounded key range uses the existing primary-key index. Expired rows are
  // excluded even when the scheduled cleanup has not run yet.
  const end = utcDay(now) + DAY;
  const rows = await prisma.usageBucket.findMany({
    where: {
      key: {
        gte: PREFIX + dayKey(end - 2 * filter.days * DAY),
        lt: PREFIX + dayKey(end),
        contains: ":" + (filter.check ? "check" : "live") + ":" + filter.page + ":",
      },
      expiresAt: { gt: new Date(now) },
    },
    select: { key: true, hits: true },
  });
  return summarize(rows, filter, now);
}
