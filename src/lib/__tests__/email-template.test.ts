import { describe, expect, it } from "vitest";
import { buildReportEmailDefaultMessage, buildReportEmailHtml, buildReportEmailSubject, buildReportEmailText, type ReportEmailProps } from "../email-template";

function baseProps(overrides: Partial<ReportEmailProps> = {}): ReportEmailProps {
  return {
    clientName: "Acme Co",
    reportType: "Weekly",
    dateRange: "July 18 - July 24",
    shareLink: "https://nextreport.net/r/abc123xyz789",
    senderName: "Jordan Lee",
    ...overrides,
  };
}

describe("buildReportEmailSubject", () => {
  it("matches the spec's [ClientName] — [ReportType] Report — [DateRange] format", () => {
    expect(buildReportEmailSubject(baseProps())).toBe("Acme Co — Weekly Report — July 18 - July 24");
  });
});

describe("platform-aware email defaults", () => {
  it.each([["META", "Meta Ads"], ["GA4", "Google Analytics"], ["SEARCH_CONSOLE", "Google Search Console"]])("names the saved source %s in the subject and message", (platform, label) => {
    const props = baseProps({ platform });
    expect(buildReportEmailSubject(props)).toBe(`Acme Co — Weekly ${label} Report — July 18 - July 24`);
    const message = buildReportEmailDefaultMessage(props);
    expect(message).toBe(`Hi Acme Co,\n\nYour Weekly Performance Report (${label}) for July 18 - July 24 is ready to review.\n\nView the live report here:\nhttps://nextreport.net/r/abc123xyz789\n\nPlease take a look when you have a moment and share any questions.`);
    expect(buildReportEmailHtml({ ...props, message })).toContain("Hi Acme Co,<br><br>");
  });
  it("rebuilds the greeting, period and link for each report", () => {
    const fresh = buildReportEmailDefaultMessage(baseProps({ clientName: "New client", dateRange: "August 1 - August 7", shareLink: "https://nextreport.net/r/new-report", platform: "META" }));
    expect(fresh).toContain("Hi New client,"); expect(fresh).toContain("August 1 - August 7"); expect(fresh).toContain("/r/new-report");
    expect(fresh).not.toContain("Acme Co"); expect(fresh).not.toContain("abc123xyz789");
  });
});

describe("buildReportEmailHtml", () => {
  it("includes the default greeting when no custom message is given", () => {
    const html = buildReportEmailHtml(baseProps());
    expect(html).toContain("Hi,");
    expect(html).toContain("Please find your Weekly performance report for July 18 - July 24 below.");
  });

  it("uses the custom message instead of the default greeting when provided", () => {
    const html = buildReportEmailHtml(baseProps({ message: "Here's this week's numbers!" }));
    expect(html).toContain("Here&#39;s this week&#39;s numbers!");
    expect(html).not.toContain("Please find your Weekly performance report");
  });

  it("renders the CTA button linking to shareLink", () => {
    const html = buildReportEmailHtml(baseProps());
    expect(html).toContain('href="https://nextreport.net/r/abc123xyz789"');
    expect(html).toContain("View Report →");
  });

  it("omits the PowerPoint download link when no driveLink is given", () => {
    const html = buildReportEmailHtml(baseProps());
    expect(html).not.toContain("Open Google Slides");
  });

  it("includes the Google Slides link when driveLink is given", () => {
    const html = buildReportEmailHtml(baseProps({ driveLink: "https://docs.google.com/presentation/d/xyz" }));
    expect(html).toContain('href="https://docs.google.com/presentation/d/xyz"');
    expect(html).toContain("Open Google Slides");
  });

  it("renders the report summary box with client, period, and sender", () => {
    const html = buildReportEmailHtml(baseProps());
    expect(html).toContain("Acme Co");
    expect(html).toContain("July 18 - July 24");
    expect(html).toContain("Jordan Lee via NextReport");
  });

  it("prefers agencyName over senderName in the 'prepared by' footer line", () => {
    const html = buildReportEmailHtml(baseProps({ agencyName: "Bright Digital" }));
    expect(html).toContain("This report was prepared by Bright Digital using NextReport");
  });

  it("falls back to senderName in the footer line when no agencyName is given", () => {
    const html = buildReportEmailHtml(baseProps());
    expect(html).toContain("This report was prepared by Jordan Lee using NextReport");
  });

  it("omits NextReport from email when white-label hidden branding is used", () => {
    const html = buildReportEmailHtml(
      baseProps({ reportBranding: { mode: "hidden", agencyName: null } }),
    );
    expect(html).not.toContain("via NextReport");
    expect(html).not.toContain("using NextReport");
    expect(html).not.toContain(">nextreport.net<");
  });

  it("includes the domain and the recipient-context disclaimer", () => {
    const html = buildReportEmailHtml(baseProps());
    expect(html).toContain("nextreport.net");
    expect(html).toContain("You are receiving this because your agency shared a performance report with you.");
  });

  it("escapes HTML in untrusted-ish fields like clientName and message", () => {
    const html = buildReportEmailHtml(baseProps({ clientName: "<b>Acme</b> & Co", message: "<script>alert(1)</script>" }));
    expect(html).not.toContain("<b>Acme</b>");
    expect(html).toContain("&lt;b&gt;Acme&lt;/b&gt; &amp; Co");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("converts newlines in a custom message to <br> tags", () => {
    const html = buildReportEmailHtml(baseProps({ message: "Line one\nLine two" }));
    expect(html).toContain("Line one<br>Line two");
  });

  it("uses only inline styles, no <link> or <style> tags referencing external stylesheets", () => {
    const html = buildReportEmailHtml(baseProps());
    expect(html).not.toContain("<link");
    expect(html).not.toContain("<style");
  });
});

describe("buildReportEmailText", () => {
  it("includes the share link and default greeting as plain text", () => {
    const text = buildReportEmailText(baseProps());
    expect(text).toContain("Please find your Weekly performance report for July 18 - July 24 below.");
    expect(text).toContain("View Report: https://nextreport.net/r/abc123xyz789");
  });

  it("includes the drive link line only when driveLink is given", () => {
    expect(buildReportEmailText(baseProps())).not.toContain("Google Slides");
    const text = buildReportEmailText(baseProps({ driveLink: "https://docs.google.com/presentation/d/xyz" }));
    expect(text).toContain("Google Slides: https://docs.google.com/presentation/d/xyz");
  });
});

it("renders one report destination while preserving other client links and an attachment note",()=>{
 const props=baseProps({platform:"META",shareLink:"https://nextreport.net/r/a/frozen-copy",driveLink:"https://docs.google.com/presentation/d/example",attachmentIncluded:true,message:"Hi Acme,\n\nView the live report here:\nhttps://nextreport.net/r/live-copy\n\nPlease review https://example.test/guide too."});
 const html=buildReportEmailHtml(props),text=buildReportEmailText(props);
 expect(html).not.toContain("/r/live-copy");expect(text).not.toContain("/r/live-copy");
 expect(html.match(/href="https:\/\/nextreport.net\/r\/a\/frozen-copy"/g)).toHaveLength(1);
 expect(html).toContain("https://example.test/guide");expect(html).toContain("Open Google Slides");
 expect(html).toContain("PowerPoint attached to this email.");
 expect(text.match(/https:\/\/nextreport.net\/r\/a\/frozen-copy/g)).toHaveLength(1);
});
