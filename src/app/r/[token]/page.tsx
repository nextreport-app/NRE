import { brandAsset } from "@/lib/brand-assets";
import { isPerformanceReport, type PerformanceReport } from "@/lib/performance-reports/model";
import { PerformanceReportView } from "@/components/performance-report-view";
import { isReportPublished } from "@/lib/report-publication";
import { restoreHistoricalShareCharts } from "@/lib/nre/share-report";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import type { ShareReportData } from "@/lib/nre/share-report";
import { isShareWebsiteReportData, type ShareWebsiteReportData } from "@/lib/nre/share-website-report";
import { ShareComparisonReportView } from "@/components/share-comparison-report-view";
import { ShareReportView, reportTypeLabel } from "@/components/share-report-view";
import { ShareWebsiteReportView, websiteReportTypeLabel } from "@/components/share-website-report-view";
import { isShareComparisonReportData, comparisonReportTypeLabel } from "@/lib/nre/share-comparison-report";
import { reportBrandingFromShareJson, sharePageTitleSuffix } from "@/lib/report-branding";

type SharedReportPayload = (
  | { kind: "ads"; data: ShareReportData }
  | { kind: "website"; data: ShareWebsiteReportData }
  | { kind: "performance"; data: PerformanceReport }
  | { kind: "comparison"; data: import("@/lib/nre/share-comparison-report").ShareComparisonReportData }) & { currency?: string; timezone?: string };

/**
 * Public, read-only, no-login report page — a client-shareable alternative
 * to the PPTX download. Reached only via an unguessable 12-character token
 * (lib/share-token.ts); see proxy.ts, which allowlists /r/ as a public
 * path. Everything rendered here comes straight out of Report.summaryJson
 * (lib/nre/share-report.ts's ShareReportData), already computed at report-
 * generation time — this page does no NRE aggregation of its own. The
 * actual presentational tree lives in components/share-report-view.tsx so
 * it can also be rendered from a fixture, independent of this DB lookup.
 *
 * cache() dedupes the DB lookup between generateMetadata and the page
 * component below, which both need the same report within one request.
 */
const getReportByToken = cache(async (token: string): Promise<SharedReportPayload | null> => {
  const report = await prisma.report.findUnique({ where: { shareToken: token }, include: { client: { select: { currency: true, timezone: true } } } });
  if (!report || !isReportPublished(report) || report.status !== "COMPLETE" || !report.summaryJson) return null;
  try {
    const parsed = JSON.parse(report.summaryJson);
    if (report.renderTemplateVariant) parsed.reportTheme = report.renderTemplateVariant;
    const dateContext = { currency: report.client?.currency, timezone: report.client?.timezone };
    if (parsed?.version !== 1) return null;
    if (isPerformanceReport(parsed)) return { ...dateContext, kind:"performance", data:parsed };
    if (isShareWebsiteReportData(parsed)) {
      return { ...dateContext, kind: "website", data: parsed };
    }
    if (isShareComparisonReportData(parsed)) {
      return { ...dateContext, kind: "comparison", data: parsed };
    }
    if (Array.isArray(parsed.campaigns) && parsed.version === 1) {
      return { ...dateContext, kind: "ads", data: restoreHistoricalShareCharts(parsed as ShareReportData) };
    }
    return null;
  } catch {
    return null;
  }
});

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const payload = await getReportByToken(token);
  if (!payload) {
    return { title: "Report not found", robots: { index: false, follow: false } };
  }

  const brandingSuffix = sharePageTitleSuffix(reportBrandingFromShareJson(payload.data));
  const title =
    payload.kind === "performance"
      ? `${payload.data.accountName} — ${payload.data.title} | ${brandingSuffix}`
      : payload.kind === "website"
      ? `${payload.data.accountName} — ${websiteReportTypeLabel()} | ${brandingSuffix}`
      : payload.kind === "comparison"
        ? `${payload.data.accountName} — ${comparisonReportTypeLabel()} | ${brandingSuffix}`
        : `${payload.data.accountName} — ${reportTypeLabel(payload.data)} | ${brandingSuffix}`;
  const description =
    payload.kind === "performance"
      ? `${payload.data.accountName} — ${payload.data.title} — ${payload.data.current.startIso} to ${payload.data.current.endIso}`
      : payload.kind === "website"
      ? `${payload.data.accountName} website traffic — ${payload.data.dateRangeLabel}`
      : payload.kind === "comparison"
        ? `${payload.data.accountName} comparison — ${payload.data.periodALabel} vs ${payload.data.periodBLabel}`
        : `${payload.data.accountName} performance report — ${payload.data.cover.dateRange}`;

  return {
    title: { absolute: title },
    description,
    openGraph: {
      title,
      description,
      images: [{ url: brandAsset("/logo.png") }],
    },
    twitter: {
      card: "summary",
      title,
      description,
      images: [brandAsset("/logo.png")],
    },
    robots: { index: false, follow: false },
  };
}

export default async function SharedReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const payload = await getReportByToken(token);
  if (!payload) notFound();

  if (payload.kind === "performance") return <PerformanceReportView data={payload.data} shareToken={token}/>;
  if (payload.kind === "website") {
    return <ShareWebsiteReportView data={payload.data} shareToken={token} />;
  }

  if (payload.kind === "comparison") {
    return <ShareComparisonReportView clientCurrency={payload.currency} clientTimezone={payload.timezone} data={payload.data} shareToken={token} />;
  }

  return <ShareReportView clientCurrency={payload.currency} clientTimezone={payload.timezone} data={payload.data} shareToken={token} />;
}
