import "@/app/marketing-detail.css";
import { MarketingPageIcon } from "@/components/marketing/page-icon";
import { Breadcrumbs } from "@/components/breadcrumbs";
import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { PublicNav } from "@/components/public-nav";
import { BetaBanner } from "@/components/beta-banner";
import { DEFAULT_KEYWORDS, pageMetadata } from "@/lib/seo";
import { MetaAdsReportingLink } from "@/components/meta-ads-reporting-link";
import {
  META_CSV_EXPORT_PATH,
  META_CSV_HELP_BY_OBJECTIVE,
} from "@/lib/nre/meta-csv-export-guide";
import { TryNextReportCtaSection } from "@/components/home/try-next-report-cta-section";
import { MetaWalkthroughVideo } from "@/components/meta-walkthrough-video";

export const metadata: Metadata = pageMetadata({
  title: "CSV Export Guide",
  description:
    "Export the right Meta Ads CSV for NextReport: reporting dates, breakdowns, required columns and a final upload checklist.",
  path: "/help/download",
  keywords: [
    "meta ads csv export",
    "csv to ppt",
    "meta reporting csv columns",
    ...DEFAULT_KEYWORDS,
  ],
});
const steps = [
  [
    "Choose your ad account",
    "Open Meta Ads Reporting and select the ad account that belongs to your client.",
  ],
  [
    "Build a Campaign report",
    "Set the dates requested on NextReport’s Import step. Keep the original campaign names and identifiers.",
  ],
  [
    "Choose the breakdown",
    "Use Day for Weekly, Daily and custom comparisons. For a breakdown report, include Day and the matching segment, such as age or placement.",
  ],
  [
    "Add columns, then export",
    "Include the base metrics below and any objective-specific results. Save the report, then choose Export table data → CSV.",
  ],
];

export default async function DownloadGuidePage() {
  const session = await auth();
  const loggedIn = !!session?.user;
  return (
    <>
      <BetaBanner />
      <PublicNav loggedIn={loggedIn} />
      <main className="nre-marketing-detail nre-detail-download flex-1">
        <section className="nre-detail-hero px-6 text-center">
          <div className="mx-auto max-w-3xl">
            <Breadcrumbs current="CSV Export Guide" />
            <div className="mt-4">
              <MarketingPageIcon name="download" />
            </div>
            <h1>Export the right Meta Ads CSV</h1>
            <p className="mx-auto mt-4 max-w-xl text-base text-ink-secondary">
              Choose your dates, include the right columns and upload your file
              to NextReport.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <MetaAdsReportingLink
                variant="button"
                className="nre-guide-primary"
              >
                Open Meta Ads Reporting ↗
              </MetaAdsReportingLink>
              <Link className="nre-guide-secondary" href="#export-steps">
                See export steps ↓
              </Link>
            </div>
            <p className="mt-4 text-sm text-ink-secondary">
              Using API sync? You can fetch Meta data directly in the report
              wizard.
            </p>
          </div>
        </section>
        <div className="nre-guide-content mx-auto max-w-5xl space-y-8 px-6 py-12">
          <nav aria-label="CSV guide sections" className="nre-guide-jump">
            <a href="#export-steps">Export steps</a>
            <a href="#meta-metrics">Columns to include</a>
            <a href="#upload-checklist">Before uploading</a>
            <a href="#video-walkthrough">Watch walkthrough</a>
          </nav>
          <section id="meta-ads" className="nre-guide-section">
            <div id="export-steps">
              <p className="nre-guide-eyebrow">In Meta Ads Manager</p>
              <h2>Export your campaign data</h2>
            </div>
            <ol className="nre-guide-grid mt-6">
              {steps.map(([title, body], index) => (
                <li
                  className="nre-guide-card flex items-start gap-4"
                  key={title}
                >
                  <span className="nre-guide-number" aria-hidden="true">
                    {index + 1}
                  </span>
                  <div>
                    <h3>{title}</h3>
                    <p>{body}</p>
                  </div>
                </li>
              ))}
            </ol>
            <aside className="nre-guide-note mt-5">
              <strong>Monthly report?</strong> Campaign totals or Month
              breakdown are also supported. Include Reporting starts and
              Reporting ends, with one row per campaign per month.
            </aside>
          </section>
          <section id="meta-metrics" className="nre-guide-section">
            <p className="nre-guide-eyebrow">Build your column selection</p>
            <h2>Start with these metrics</h2>
            <p className="mt-3 text-sm text-ink-secondary">
              Include these where available, then add the results that match
              your campaign objective.
            </p>
            <ul className="nre-guide-metrics mt-5">
              {META_CSV_EXPORT_PATH.baseColumnsInExport.map((metric) => (
                <li key={metric}>
                  <span aria-hidden="true">✓</span>
                  {metric}
                </li>
              ))}
            </ul>
            <div className="mt-6 border-t border-navy-border pt-6">
              <h3>Additional metrics for your objective</h3>
              <ul className="nre-guide-extra-metrics mt-4">
                {META_CSV_HELP_BY_OBJECTIVE.metrics.map((metric) => (
                  <li key={metric}>{metric}</li>
                ))}
              </ul>
              <p className="mt-4 text-sm text-ink-secondary">
                The Import step shows the exact columns needed for your selected
                report type. Keep Meta’s original column headers.
              </p>
            </div>
          </section>
          <section
            id="upload-checklist"
            className="nre-guide-section nre-guide-checklist"
          >
            <p className="nre-guide-eyebrow">Back in NextReport</p>
            <h2>A quick check before you upload</h2>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {[
                "The file is a CSV, not an Excel workbook.",
                "The ad account and date range match your report.",
                "The breakdown matches the report type.",
                "Campaign identifiers and column headers are unchanged.",
              ].map((text) => (
                <li className="flex gap-3 text-sm" key={text}>
                  <span aria-hidden="true" className="nre-guide-check">
                    ✓
                  </span>
                  {text}
                </li>
              ))}
            </ul>
            <p className="mt-5 text-sm text-ink-secondary">
              Open the client’s report wizard, select your report type and
              upload on Import. Review the detected campaigns and metrics before
              generating.
            </p>
            <Link
              className="nre-guide-text-link"
              href={loggedIn ? "/clients" : "/signup"}
            >
              {loggedIn ? "Go to My Clients →" : "Start your free trial →"}
            </Link>
          </section>
          <details className="nre-guide-section">
            <summary className="cursor-pointer font-semibold">
              Optional: add a previous-month file to a weekly report
            </summary>
            <div className="mt-4 space-y-3 text-sm text-ink-secondary">
              <p>
                Export the last full calendar month with a Day breakdown, using
                the same ad account and columns. Upload it in the Previous month
                section on Import.
              </p>
              <p>
                This adds historical context alongside the current month-to-date
                figures on the Monthly Overview slide. For a comparison report,
                select Compare in the wizard.
              </p>
            </div>
          </details>
          <section className="nre-guide-section nre-guide-video">
            <p className="nre-guide-eyebrow">Follow along</p>
            <h2>Watch the export walkthrough</h2>
            <p className="mt-3 text-sm text-ink-secondary">
              See the CSV export and report wizard in action. Open Step guide
              for written instructions alongside the video.
            </p>
            <div className="mt-6">
              <MetaWalkthroughVideo showChapters={false} showStepGuide />
            </div>
          </section>
        </div>
        <TryNextReportCtaSection loggedIn={loggedIn} />
      </main>
    </>
  );
}
