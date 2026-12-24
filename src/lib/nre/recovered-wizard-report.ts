import { isLaunchReportTypeEnabled } from "@/lib/meta-launch-scope";
import type { ShareReportData } from "./share-report";

/** A completed report identifies its layout, but cannot recreate the original
 * import, selection, campaign filters, draft dates or scheduling configuration. */
export function recoveredWizardReport(share: Partial<ShareReportData> | null | undefined) {
  if (share?.platform !== "META" || !share.reportType || !isLaunchReportTypeEnabled(share.reportType)) {
    return null;
  }
  const meta = share.metaContent;
  const standalone = !!meta && (meta.includeStandard !== true || !!meta.reportKind);
  const title = typeof meta?.title === "string" ? meta.title.trim() : "";
  return {
    reportType: share.reportType,
    standalone,
    title: standalone ? title || "Meta Ads report" : null,
    range: typeof share.cover?.dateRange === "string" ? share.cover.dateRange : "",
  };
}
