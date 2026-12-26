import { performanceTitle } from "../performance-reports/titles";
import { reportDeliverySummary } from "../report-delivery-summary";
import { buildReportBrandingSettings, reportBrandingFromShareJson } from "../report-branding";
import {
  buildReportEmailHtml,
  buildReportEmailText,
  buildReportEmailSubject,
} from "../email-template";
/** One saved-report description/branding contract for manual and scheduled client emails. */
export function reportEmailCopy(
  report: {
    reportType: string;
    platform?: string;
    summaryJson: string | null;
    weekStart: string | null;
    weekEnd: string | null;
    shareToken: string | null;
    slidesUrl?: string | null;
  },
  user: {
    name?: string | null;
    email: string;
    agencyName?: string | null;
    reportBrandingMode?: string | null;
  },
  clientName: string,
  message?: string,
  attachPptx = false,
) {
  const summary = reportDeliverySummary(report);
  let branding = buildReportBrandingSettings(user);
  try {
    const saved = report.summaryJson && JSON.parse(report.summaryJson);
    if (saved && typeof saved === "object")
      branding = reportBrandingFromShareJson(saved);
  } catch {
    // With no readable report snapshot, keep the account's branding preference.
  }
  const label =
    report.platform &&
    ["GA4", "SEARCH_CONSOLE", "UNIFIED"].includes(report.platform)
      ? performanceTitle(report.platform)
      : summary.reportType.toLowerCase() + " report";
  const content = {
    clientName,
    platform: report.platform,
    attachmentIncluded: attachPptx,
    ...summary,
    shareLink: `https://nextreport.net/r/${report.shareToken}`,
    driveLink: report.slidesUrl ?? undefined,
    senderName: user.name || user.email,
    agencyName: user.agencyName ?? undefined,
    reportBranding: branding,
    message:
      message?.trim() ||
      (attachPptx
        ? `Hi,\n\nYour ${label} for ${summary.dateRange} is attached as a PowerPoint. You can also view it using the browser link below.`
        : undefined),
  };
  return {
    subject: buildReportEmailSubject(content),
    text: buildReportEmailText(content),
    html: buildReportEmailHtml(content),
  };
}
