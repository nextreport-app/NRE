import { evidenceForMonth } from "./evidence-store";
import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import { formatDateUS, getMonthName } from "../nre/dates";
import { reportApprovalDigest } from "../report-schedules/approval";
import { buildReportBrandingSettings } from "../report-branding";
import { performanceReportSchema, type PerformanceReport } from "./model";
import {
  closedMonth,
  composeMonthly,
  type MonthlyRequest,
  type MonthlySource,
} from "./monthly";

const value = z.string().trim().min(1).max(80);
const metaSchema = z.object({
  version: z.literal(1),
  platform: z.literal("META"),
  reportType: z.literal("MONTHLY"),
  isPaused: z.literal(false),
  // Monthly exports store the selected calendar window in mtdRow.
  // periodRow is reserved for the optional previous-month comparison.
  mtdRow: z.object({
    hasData: z.literal(true),
    monthName: value.optional(),
    spend: value,
    impressions: value,
    ctr: value,
    cpc: value,
    resultColumns: z
      .array(
        z.object({ label: value, value, costLabel: value, cprValue: value }),
      )
      .max(32),
  }),
});
type Saved = {
  id: string;
  platform: string;
  reportType: string;
  displayName: string | null;
  summaryJson: string | null;
  fileName: string | null;
  filePath: string | null;
  shareToken: string | null;
  requiresApproval: boolean;
  approvedAt: Date | null;
  createdAt: Date;
  scheduleRun: { status: string; approvalDigest: string | null } | null;
};
export function projectSource(
  row: Saved,
  range: PerformanceReport["current"],
  zone: string,
  scope = "",
): MonthlySource | null {
  if (!row.filePath || !row.summaryJson) return null;
  if (
    row.requiresApproval &&
    (!row.approvedAt ||
      !row.scheduleRun ||
      (row.scheduleRun.status !== "SENT" &&
        (row.scheduleRun.status !== "APPROVED" ||
          row.scheduleRun.approvalDigest !== reportApprovalDigest(row))))
  )
    return null;
  let raw: unknown;
  try {
    raw = JSON.parse(row.summaryJson);
  } catch {
    return null;
  }
  const version = createHash("sha256")
    .update(
      // Require a fresh review for Meta previews made before the row correction.
      JSON.stringify([
        row.id,
        reportApprovalDigest(row),
        zone,
        range,
        scope,
        ...(row.platform === "META" ? ["monthly-mtd-v2"] : []),
      ]),
    )
    .digest("hex");
  const name = row.displayName || "Saved report";
  return projectMonthlyTotals(raw, range, {
    version, name, platform: row.platform, reportType: row.reportType, zone, captured: row.createdAt.toISOString(),
  });
}

// Live schedules use the same allowlist as saved reports. Only aggregate rows
// enter the combined draft, never private breakdowns, titles, queries or IDs.
export function projectMonthlyTotals(
  raw: unknown,
  range: PerformanceReport["current"],
  row: Pick<Saved, "platform" | "reportType"> & Pick<MonthlySource, "version" | "name" | "zone" | "captured">,
): MonthlySource | null {
  const { version, name, zone } = row;
  if (row.platform === "META" && row.reportType === "MONTHLY") {
    const meta = metaSchema.safeParse(raw);
    if (!meta.success) return null;
    const r = meta.data.mtdRow;
    if (r.monthName && r.monthName !== getMonthName(range.startIso)) return null;
    return {
      version,
      name,
      platform: "META",
      property: "Selected campaigns in the saved Meta Ads report",
      zone,
      captured: row.captured,
      metrics: [
        ["Spend", r.spend],
        ["Impressions", r.impressions],
        ["CTR", r.ctr],
        ["CPC", r.cpc],
        ...r.resultColumns.flatMap((c) => [
          [c.label, c.value],
          [c.costLabel, c.cprValue],
        ]),
      ],
    };
  }
  const parsed = performanceReportSchema.safeParse(raw);
  if (!parsed.success || row.reportType !== "WEBSITE") return null;
  const d = parsed.data;
  const platform =
    d.source === "ga4"
      ? "GA4"
      : d.source === "search-console"
        ? "SEARCH_CONSOLE"
        : null;
  if (
    !platform ||
    row.platform !== platform ||
    d.current.startIso !== range.startIso ||
    d.current.endIso !== range.endIso ||
    !Number.isFinite(Date.parse(d.checkedAt)) ||
    d.warnings.some((w) => w.startsWith("The source reported no activity"))
  )
    return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: d.timezone });
  } catch {
    return null;
  }
  const overview = d.sections.find((s) => s.key === "overview");
  const metrics = overview?.rows
    .filter((r) => r.length >= 2)
    .map((r) => r.slice(0, 2));
  if (
    !metrics?.length ||
    metrics.length > 24 ||
    !metrics.some((r) => /\d/.test(r[1]))
  )
    return null;
  return {
    version,
    name,
    platform,
    property: d.propertyName,
    captured: d.checkedAt,
    zone: d.timezone,
    metrics,
  };
}

export async function monthlyOptions(
  userId: string,
  clientId: string,
  month: string,
) {
  const client = await prisma.client.findFirst({
    where: { id: clientId, userId },
    include: { user: true },
  });
  if (!client) throw new ServiceError("Client not found.", 404);
  const range = closedMonth(month, client.timezone);
  // Bind the preview to the chosen account, connected properties and brand.
  const scope = JSON.stringify([
    client.accountName,
    client.currency,
    client.metaAdAccountId,
    client.ga4PropertyId,
    client.gscSiteUrl,
    buildReportBrandingSettings(client.user),
  ]);
  const options: MonthlySource[] = [];
  for (const platform of ["META", "GA4", "SEARCH_CONSOLE"] as const) {
    const rows = await prisma.report.findMany({
      where: {
        clientId,
        client: { userId },
        status: "COMPLETE",
        platform,
        reportType: platform === "META" ? "MONTHLY" : "WEBSITE",
        weekStart: { in: [range.startIso, formatDateUS(range.startIso)] },
        weekEnd: { in: [range.endIso, formatDateUS(range.endIso)] },
        filePath: { not: null },
        OR: [{ requiresApproval: false }, { approvedAt: { not: null } }],
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 10,
      select: {
        id: true,
        summaryJson: true,
        displayName: true,
        platform: true,
        reportType: true,
        createdAt: true,
        requiresApproval: true,
        approvedAt: true,
        filePath: true,
        fileName: true,
        shareToken: true,
        scheduleRun: { select: { status: true, approvalDigest: true } },
      },
    });
    for (const row of rows) {
      const option = projectSource(row, range, client.timezone, scope);
      if (option) options.push(option);
    }
  }
  return { client, range, options };
}
export async function monthlySnapshot(
  userId: string,
  clientId: string,
  input: MonthlyRequest,
) {
  const { client, range, options } = await monthlyOptions(
    userId,
    clientId,
    input.month,
  );
  const selected = options.filter((o) => input.versions.includes(o.version));
  if (selected.length !== input.versions.length)
    throw new ServiceError(
      "A selected source changed or is no longer available. Reload and review the month again.",
      409,
    );
  const selectedIds = input.evidence ?? [];
  const notes = selectedIds.length
    ? (await evidenceForMonth(client, input.month)).filter((n) =>
        selectedIds.includes(n.id),
      )
    : [];
  if (notes.length !== selectedIds.length)
    throw new ServiceError(
      "An optional section changed. Reload and review your selection.",
      409,
    );
  const data = composeMonthly(client, range, selected, input, notes);
  data.reportBranding = buildReportBrandingSettings(client.user);
  return { client, data };
}
