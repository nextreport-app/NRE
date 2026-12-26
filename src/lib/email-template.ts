import { emailBrandWordmark } from "@/lib/brand-email";
import {
  buildReportBrandingSettings,
  emailBrandingHeader,
  emailFooterPrimary,
  emailFooterSiteLine,
  emailGeneratedByLine,
  type ReportBrandingSettings,
} from "@/lib/report-branding";

/**
 * Report email HTML/subject builder — read by lib/email.ts's sendReportEmail.
 * Inline CSS only (external stylesheets are unreliable across email
 * clients). A PNG wordmark preserves the approved artwork, with alt text
 * when a recipient blocks remote images. White-label rules still apply.
 */

export interface ReportEmailProps {
  clientName: string;
  /** Human label, already resolved by the caller — "Weekly" / "Monthly" / "Comparison", not the raw ReportType enum value. */
  reportType: string;
  /** Saved report source, independent of its cadence. */
  platform?: string;
  attachmentIncluded?: boolean;
  dateRange: string;
  /** Full https://nextreport.net/r/[shareToken] URL. */
  shareLink: string;
  /** Report.slidesUrl (Google Slides), if this report was ever saved to Drive. */
  driveLink?: string;
  senderName: string;
  agencyName?: string;
  reportBranding?: ReportBrandingSettings;
  /** Sender-editable note from the review form; replaces the default greeting. */
  message?: string;
}

const BG = "#f3f6fb";
const CARD_BG = "#ffffff";
const BORDER = "#dce4ef";
const ACCENT = "#2265de";
const TEXT = "#162d4d";
const TEXT_MUTED = "#566881";

function reportNoun({reportType,platform}:ReportEmailProps) {
  if (platform === "UNIFIED") return "unified monthly client report";
  if (platform === "GA4" || platform === "SEARCH_CONSOLE") return deliveryTitle(reportType,platform);
  return reportType+" performance report";
}
function deliveryTitle(type:string, platform?:string) {
  if (platform === "UNIFIED") return "Unified monthly client report";
  if (platform === "GA4" && type === "Website analytics") return "Google Analytics 4 report";
  if (platform === "SEARCH_CONSOLE" && type === "Search performance") return "Search Console report";
  const source = reportEmailPlatformLabel(platform);
  return `${type} ${source ? `${source} ` : ""}Report`;
}

export function buildReportEmailSubject({
  clientName,
  reportType,
  dateRange,
  platform,
}: Pick<ReportEmailProps, "clientName" | "reportType" | "dateRange" | "platform">): string {
  return `${clientName} — ${deliveryTitle(reportType,platform)} — ${dateRange}`.replace(/[\r\n]+/g," ").slice(0,160);
}

function reportEmailPlatformLabel(platform?: string): string {
  return ({ META: "Meta Ads", GOOGLE: "Google Ads", TIKTOK: "TikTok Ads", GA4: "Google Analytics", SEARCH_CONSOLE: "Google Search Console" } as Record<string, string>)[platform ?? ""] ?? "";
}

/** Fresh, editable copy for this saved report, never reused from an earlier report. */
export function buildReportEmailDefaultMessage({ clientName, reportType, dateRange, platform, shareLink }: Pick<ReportEmailProps, "clientName" | "reportType" | "dateRange" | "platform" | "shareLink">): string {
  const monthly = platform === "UNIFIED" || (platform === "GA4" && reportType === "Website analytics") || (platform === "SEARCH_CONSOLE" && reportType === "Search performance");
  const source = monthly ? "" : reportEmailPlatformLabel(platform);
  const title = monthly ? deliveryTitle(reportType,platform) : /performance|analytics|breakdown/i.test(reportType) ? `${reportType} Report` : `${reportType} Performance Report`;
  return `Hi ${clientName},\n\nYour ${title}${source ? ` (${source})` : ""} for ${dateRange} is ready to review.${shareLink ? `\n\nView the live report here:\n${shareLink}` : ""}\n\nPlease take a look when you have a moment and share any questions.`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** \n -> <br> after escaping, so a multi-line custom message renders as written instead of collapsing to one line. */
function escapeHtmlMultiline(value: string): string {
  return escapeHtml(value).replace(/\n/g, "<br>");
}

/** Report navigation is rendered once as the main CTA, not repeated in the note. */
function emailMessage(message: string): string {
  return message.replace(/(?:^|\n)(?:View the live report here:[ \t]*\n)?https:\/\/nextreport\.net\/r\/(?:a\/)?[A-Za-z0-9_-]+\/?[ \t]*(?=\n|$)/gi, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function buildReportEmailHtml(props: ReportEmailProps): string {
  const branding = props.reportBranding ?? buildReportBrandingSettings({ agencyName: props.agencyName });
  const header = emailBrandingHeader(branding);
  const clientName = escapeHtml(props.clientName);
  const reportType = escapeHtml(reportNoun(props));
  const dateRange = escapeHtml(props.dateRange);
  const generatedBy = escapeHtml(emailGeneratedByLine(branding, props.senderName));
  const footerPrimary = emailFooterPrimary(branding, props.senderName, props.agencyName);
  const footerSite = emailFooterSiteLine(branding);
  const shareLink = escapeHtml(props.shareLink);

  const bodyParagraph = props.message
    ? `<p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:${TEXT};">${escapeHtmlMultiline(emailMessage(props.message))}</p>`
    : `<p style="margin:0 0 8px;font-size:15px;line-height:1.6;color:${TEXT};">Hi,</p>
    <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:${TEXT};">
      Please find your ${reportType} for ${dateRange} below.
    </p>`;

  const driveRow = props.driveLink
    ? `<p style="margin:16px 0 0;font-size:13px;text-align:center;">
        <a href="${escapeHtml(props.driveLink)}" style="color:${ACCENT};text-decoration:none;border:1px solid ${BORDER};border-radius:6px;display:inline-block;padding:10px 16px;">Open Google Slides</a>
      </p>`
    : "";

  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background-color:${BG};font-family:Arial,Helvetica,sans-serif;overflow-wrap:anywhere;word-break:break-word;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;background-color:${BG};padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;max-width:600px;">
            <tr>
              <td style="padding-bottom:20px;text-align:center;">
                ${
                  header.showNextReportWordmark
                    ? emailBrandWordmark(undefined, false)
                    : branding.mode === "agency" ? `<span style="font-size:18px;font-weight:700;color:${TEXT};">${escapeHtml(header.subtitle)}</span>` : ""
                }
                <p style="margin:6px 0 0;font-size:13px;color:${TEXT_MUTED};">${escapeHtml(deliveryTitle(props.reportType,props.platform))}</p>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;background-color:${CARD_BG};border:1px solid ${BORDER};border-radius:12px;">
                ${bodyParagraph}
                <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;">
                  <tr>
                    <td style="border-radius:6px;background-color:${ACCENT};">
                      <a href="${shareLink}" style="display:inline-block;padding:12px 28px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">View Report →</a>
                    </td>
                  </tr>
                </table>
                ${driveRow}
                ${props.attachmentIncluded ? `<p style="margin:18px 0 0;text-align:center;font-size:12px;color:${TEXT_MUTED};">PowerPoint attached to this email.</p>` : ""}
              </td>
            </tr>
            <tr>
              <td style="padding:20px 4px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${BORDER};border-radius:8px;">
                  <tr>
                    <td style="padding:16px 20px;font-size:13px;line-height:1.9;color:${TEXT_MUTED};">
                      <strong style="color:${TEXT};">Client:</strong> ${clientName}<br>
                      <strong style="color:${TEXT};">Period:</strong> ${dateRange}<br>
                      <strong style="color:${TEXT};">Generated by:</strong> ${generatedBy}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding-top:20px;text-align:center;">
                ${
                  footerPrimary
                    ? `<p style="margin:0 0 4px;font-size:12px;color:${TEXT_MUTED};">${escapeHtml(footerPrimary)}</p>`
                    : ""
                }
                ${
                  footerSite
                    ? `<p style="margin:0 0 12px;font-size:12px;color:${TEXT_MUTED};">${escapeHtml(footerSite)}</p>`
                    : `<p style="margin:0 0 12px;font-size:12px;color:${TEXT_MUTED};">&nbsp;</p>`
                }
                <p style="margin:0;font-size:11px;color:${TEXT_MUTED};">
                  You are receiving this because your agency shared a performance report with you.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function buildReportEmailText(props: ReportEmailProps): string {
  const branding = props.reportBranding ?? buildReportBrandingSettings({ agencyName: props.agencyName });
  const lines = [
    (props.message ? emailMessage(props.message) : undefined) ?? `Hi,\n\nPlease find your ${reportNoun(props)} for ${props.dateRange} below.`,
    "",
    `View Report: ${props.shareLink}`,
  ];
  if (props.driveLink) lines.push(`Google Slides: ${props.driveLink}`);
  if (props.attachmentIncluded) lines.push("PowerPoint attached to this email.");
  lines.push(
    "",
    `Client: ${props.clientName}`,
    `Period: ${props.dateRange}`,
    `Generated by: ${emailGeneratedByLine(branding, props.senderName)}`,
  );
  const footerPrimary = emailFooterPrimary(branding, props.senderName, props.agencyName);
  const footerSite = emailFooterSiteLine(branding);
  if (footerPrimary) lines.push("", footerPrimary);
  if (footerSite) lines.push(footerSite);
  return lines.join("\n");
}
