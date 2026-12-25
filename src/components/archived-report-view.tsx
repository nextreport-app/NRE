import { PerformanceReportView } from "./performance-report-view";
import { ShareReportView } from "./share-report-view";
import { ShareWebsiteReportView } from "./share-website-report-view";
import { ShareComparisonReportView } from "./share-comparison-report-view";
import { isPerformanceReport } from "@/lib/performance-reports/model";
import { isShareWebsiteReportData } from "@/lib/nre/share-website-report";
import { isShareComparisonReportData } from "@/lib/nre/share-comparison-report";
import {
  restoreHistoricalShareCharts,
  type ShareReportData,
} from "@/lib/nre/share-report";

function frozenPayload(summaryJson: string | null) {
  try {
    const parsed = JSON.parse(summaryJson ?? "null");
    if (parsed?.version !== 1) return null;
    if (isPerformanceReport(parsed))
      return { kind: "performance" as const, data: parsed };
    if (isShareWebsiteReportData(parsed))
      return { kind: "website" as const, data: parsed };
    if (isShareComparisonReportData(parsed))
      return { kind: "comparison" as const, data: parsed };
    if (Array.isArray(parsed.campaigns))
      return {
        kind: "ads" as const,
        data: restoreHistoricalShareCharts(parsed as ShareReportData),
      };
  } catch {}
  return null;
}
export function ArchivedReportView({
  summaryJson,
  currency,
  timezone,
  shareToken,
  coverAsSection = false,
}: {
  summaryJson: string | null;
  currency: string;
  timezone: string;
  shareToken?: string;
  coverAsSection?: boolean;
}) {
  const payload = frozenPayload(summaryJson);
  if (!payload)
    return (
      <p className="p-6">
        Browser preview is unavailable for this older report. Download the
        PowerPoint for this report.
        {shareToken && <a className="mt-3 block underline" href={`/api/r/${shareToken}/download`}>Download PPTX</a>}
      </p>
    );
  if (payload.kind === "performance")
    return (
      <PerformanceReportView data={payload.data} coverAsSection={coverAsSection} shareToken={shareToken} />
    );
  if (payload.kind === "website")
    return (
      <ShareWebsiteReportView data={payload.data} coverAsSection={coverAsSection} shareToken={shareToken} />
    );
  if (payload.kind === "comparison")
    return (
      <ShareComparisonReportView
        data={payload.data}
        coverAsSection={coverAsSection} shareToken={shareToken}
        clientCurrency={currency}
        clientTimezone={timezone}
      />
    );
  return (
    <ShareReportView
      data={payload.data}
      coverAsSection={coverAsSection} shareToken={shareToken}
      clientCurrency={currency}
      clientTimezone={timezone}
    />
  );
}
