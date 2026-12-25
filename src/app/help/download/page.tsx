import "@/app/marketing-detail.css";
import { MarketingPageIcon } from "@/components/marketing/page-icon";
import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { auth } from "@/lib/auth";
import { PublicNav } from "@/components/public-nav";
import { BetaBanner } from "@/components/beta-banner";
import { pageMetadata } from "@/lib/seo";
import { MetaAdsReportingLink } from "@/components/meta-ads-reporting-link";
import {
  META_CSV_EXPORT_PATH,
  META_CSV_HELP_BY_OBJECTIVE,
  META_CSV_HELP_PREVIOUS_MONTH,
} from "@/lib/nre/meta-csv-export-guide";
import { TryNextReportCtaSection } from "@/components/home/try-next-report-cta-section";
import { MetaWalkthroughVideo } from "@/components/meta-walkthrough-video";

export const metadata: Metadata = pageMetadata({
  title: "How to export a Meta Ads report to CSV",
  description:
    "Export daily campaign data from Meta Ads Manager. Choose dates, include the right columns for each objective and check your CSV before importing it.",
  path: "/help/download",
});

function VerticalMetricList({
  metrics,
  className = "mt-2 space-y-1.5 border-l-2 border-navy-border pl-4 text-[15px] leading-relaxed text-ink-secondary",
}: {
  metrics: readonly string[];
  className?: string;
}) {
  return (
    <ul className={className}>
      {metrics.map((metric) => (
        <li key={metric}>{metric}</li>
      ))}
    </ul>
  );
}

function HelpBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="nre-csv-help-card rounded-lg border border-navy-border bg-navy/30 px-4 py-4">
      <h3 className="text-[16px] font-semibold text-white">{title}</h3>
      <div className="mt-2">{children}</div>
    </div>
  );
}

export default async function DownloadGuidePage() {
  const session = await auth();
  const loggedIn = !!session?.user;
  return (
    <>
      <BetaBanner />
      <PublicNav loggedIn={loggedIn} />
      <main className="nre-marketing-detail nre-detail-download flex-1">
        <section className="nre-detail-hero bg-navy px-6 py-12 text-center">
          <div className="mx-auto max-w-2xl">
            <MarketingPageIcon name="download" />
            <h1 className="text-3xl font-bold text-white sm:text-4xl">Export a CSV from Meta Ads</h1>
            <p className="mt-3 text-base text-ink-muted">
              Export once in Ads Manager, upload on Import.{" "}
              <MetaAdsReportingLink variant="help">Meta Ads Reporting Section</MetaAdsReportingLink>
            </p>
          </div>
        </section>

        <div className="nre-csv-layout mx-auto max-w-5xl space-y-8 px-6 py-12">
          <div className="nre-csv-video space-y-4">
            <div>
              <h2 className="text-xl font-semibold text-white">Video walkthrough</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-secondary">
                Quick overview of the Meta CSV export → NextReport wizard flow. Open <strong className="font-medium text-white">Step guide</strong> for the short version.
              </p>
            </div>
            <MetaWalkthroughVideo showChapters showStepGuide />
          </div>

          <section id="meta-ads" className="space-y-6 rounded-lg border border-navy-border bg-navy-panel p-6">
            <h2 className="text-xl font-semibold text-accent-orange">Meta Ads</h2>
            <p className="text-[15px] leading-relaxed text-ink-secondary">
              <MetaAdsReportingLink variant="button" className="mr-2 nre-guide-primary">
                Meta Ads Reporting Section →
              </MetaAdsReportingLink>
              Jump straight to the reporting section in Ads Manager (same place you export the day-wise CSV).
            </p>

            <div className="nre-help-amber-callout space-y-4 rounded-lg border border-amber-500/35 bg-amber-950/20 p-5">
              <p className="text-[16px] font-semibold text-amber-100">{META_CSV_EXPORT_PATH.title}</p>

              <div>
                <p className="text-[14px] font-medium text-amber-100/90">Steps</p>
                <VerticalMetricList metrics={META_CSV_EXPORT_PATH.exportSteps} className="nre-csv-export-steps" />
              </div>

              <p className="text-[15px] leading-relaxed text-amber-100/90">{META_CSV_EXPORT_PATH.dayBreakdownImportant}</p>

              <hr className="border-amber-500/25" />

              <div>
                <p className="text-[15px] leading-relaxed text-ink-secondary">{META_CSV_EXPORT_PATH.baseColumnsIntro}</p>
                <VerticalMetricList
                  metrics={META_CSV_EXPORT_PATH.baseColumnsInExport}
                  className="nre-csv-base-metrics"
                />
                <p className="mt-2 text-[15px] text-ink-secondary">{META_CSV_EXPORT_PATH.baseColumnsOutro}</p>
              </div>

              <p className="text-[15px] leading-relaxed text-ink-secondary">{META_CSV_EXPORT_PATH.saveTip}</p>
            </div>

            <div id="meta-metrics" className="space-y-4">
              <HelpBlock title={META_CSV_HELP_BY_OBJECTIVE.title}>
                <VerticalMetricList metrics={META_CSV_HELP_BY_OBJECTIVE.metrics} className="nre-csv-objective-metrics" />
              </HelpBlock>
            </div>

            <HelpBlock title={META_CSV_HELP_PREVIOUS_MONTH.title}>
              <VerticalMetricList metrics={META_CSV_HELP_PREVIOUS_MONTH.bullets} className="nre-csv-history" />
            </HelpBlock>
          </section>
          <section className="mt-8 space-y-3">
            <h2 className="text-xl font-semibold text-ink">Check the file before importing</h2>
            <p className="leading-relaxed text-ink-secondary">
              Confirm the first and last dates in the CSV and check that its spend matches Ads Manager
              for the same campaigns and dates. If a campaign shows the wrong result, check the{" "}
              <Link href="/help/objectives" className="text-accent">campaign objective</Link>{" "}
              and the <Link href="/help/metrics" className="text-accent">metric definitions</Link>.
            </p>
            <Link href="/how-it-works#report-workflow" className="nre-guide-text-link">
              Turn your CSV into a client report →
            </Link>
          </section>
        </div>

        <TryNextReportCtaSection loggedIn={loggedIn} />
      </main>
    </>
  );
}
