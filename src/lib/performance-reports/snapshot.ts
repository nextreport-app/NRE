import { createHash } from "node:crypto";
import { prisma } from "../prisma";
import { resolveClientUser } from "../client-provider-connections";
import { websiteSnapshotSchema } from "../website-dashboard/model";
import { gscSnapshotSchema } from "../search-console/model";
import { ServiceError } from "../service-error";
import { buildPerformanceReport, type PerformanceReportRequest } from "./model";
import { buildReportBrandingSettings } from "../report-branding";

/** Never accept figures from the browser or silently substitute a newer/different date range. */
export async function performanceReportSnapshot(
  userId: string,
  clientId: string,
  input: PerformanceReportRequest,
) {
  const client = await prisma.client.findFirst({
    where: { id: clientId, userId },
    include: { user: true },
  });
  if (!client) throw new ServiceError("Not found", 404);
  const user = await resolveClientUser(client.user, client);
  const ga = input.source === "ga4",
    token = ga ? user.ga4RefreshToken : user.gscRefreshToken;
  if (!token || !(ga ? user.ga4Enabled : user.gscEnabled))
    throw new ServiceError(
      "Reconnect this data source in Client settings before creating a report.",
      409,
    );
  const key = createHash("sha256").update(token).digest("hex");
  const records = ga
    ? await prisma.websiteDashboardSnapshot.findMany({
        where: {
          clientId,
          propertyId: client.ga4PropertyId ?? "",
          connectionKey: key,
        },
      })
    : await prisma.searchConsoleSnapshot.findMany({
        where: {
          clientId,
          siteUrl: client.gscSiteUrl ?? "",
          connectionKey: key,
        },
      });
  for (const record of records) {
    if (record.error || (record.leaseUntil && record.leaseUntil > new Date()))
      continue;
    let raw: unknown;
    try {
      raw = JSON.parse(record.dataJson ?? "null");
    } catch {
      continue;
    }
    const parsed = ga
      ? websiteSnapshotSchema.safeParse(raw)
      : gscSnapshotSchema.safeParse(raw);
    if (!parsed.success) continue;
    const s = parsed.data;
    if (
      s.currentPeriod.startIso !== input.start ||
      s.currentPeriod.endIso !== input.end ||
      s.checkedAt !== input.checkedAt
    )
      continue;
    if (ga && "property" in s && s.property.propertyId !== client.ga4PropertyId)
      continue;
    if (!ga && "siteUrl" in s && s.siteUrl !== client.gscSiteUrl) continue;
    const data = buildPerformanceReport(
      s,
      input.source,
      client.accountName,
      input.sections,
    );
    data.reportBranding = buildReportBrandingSettings(client.user);
    if (!data.sections.length && !data.trend)
      throw new ServiceError(
        "Choose at least one section with available data.",
        400,
      );
    return { client, data };
  }
  throw new ServiceError(
    "The dashboard data changed or is still updating. Return to the dashboard and choose Generate client report again.",
    409,
  );
}
