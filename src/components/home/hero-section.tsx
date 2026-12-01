"use client";

import Link from "next/link";
import { ReportPreviewFrame } from "@/components/marketing/report-preview-frame";
import { CtaTrustBadges } from "@/components/marketing/cta-trust-badges";
import { useSiteCopy } from "@/hooks/use-site-copy";
import { HERO_SAMPLE_VALUES } from "@/lib/marketing-report-sample";

/** Illustrative metrics use the same values in either preview design. */
function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="nre-preview-metric">
      <p className="nre-preview-metric-label">{label}</p>
      <p className="nre-preview-metric-value">{value}</p>
    </div>
  );
}

function SlideMockup({
  campaign,
  weekly,
  metrics,
}: {
  campaign: string;
  weekly: string;
  metrics: { label: string; value: string }[];
}) {
  return (
    <ReportPreviewFrame label="Report preview" compact>
      <div className="nre-preview-heading">
        <div><p className="nre-preview-eyebrow">META ADS</p><h2>{campaign}</h2></div>
        <span className="nre-preview-period">{weekly}</span>
      </div>
      <div className="nre-preview-metrics">
        {metrics.map(m => <MetricCard key={m.label} label={m.label} value={m.value} />)}
      </div>
      <div className="nre-preview-footer">
        <span className="nre-preview-check" aria-hidden="true">✓</span>
        <span>Clear metrics. Your brand. Ready to share.</span>
      </div>
    </ReportPreviewFrame>
  );
}

export function HeroSection({ loggedIn }: { loggedIn: boolean }) {
  const { marketing, home } = useSiteCopy();

  return (
    <section className="nre-hero-section bg-navy px-6 py-16 sm:py-24">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-12 lg:flex-row lg:items-center lg:justify-between lg:gap-16">
        <div className="nre-hero-copy max-w-xl text-center lg:text-left">
          <span className="inline-block rounded-full border border-navy-border bg-navy-panel px-3 py-1 text-xs font-medium tracking-wide text-ink-secondary">
            {marketing.heroBadge}
          </span>

          <h1 className="mt-5 text-[2.4rem] font-bold leading-[1.1] tracking-tight text-ink sm:text-[3.35rem]">
            {marketing.heroHeadlineAccent && marketing.heroHeadlineBefore !== undefined ? (
              <>
                {marketing.heroHeadlineBefore}
                <span className="text-accent-orange">{marketing.heroHeadlineAccent}</span>
                {marketing.heroHeadlineAfter}
              </>
            ) : (
              marketing.heroHeadline
            )}
          </h1>

          <p className="nre-hero-subtitle mt-6 max-w-lg text-base leading-relaxed text-ink-secondary sm:text-lg">
            {marketing.heroSubtext}
          </p>

          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:flex-wrap lg:justify-start">
            {loggedIn ? (
              <Link
                href="/clients"
                className="nre-hero-cta-primary inline-flex w-full items-center justify-center rounded-full px-6 py-3 text-sm font-semibold sm:w-auto"
              >
                {marketing.heroGoDashboard}
              </Link>
            ) : (
              <Link
                href="/signup"
                className="nre-hero-cta-primary inline-flex w-full items-center justify-center rounded-full px-6 py-3 text-sm font-semibold sm:w-auto"
              >
                {marketing.heroStartTrial}
              </Link>
            )}
            <Link
              href="/book-demo"
              className="nre-hero-cta-secondary inline-flex w-full items-center justify-center gap-1 rounded-full px-6 py-3 text-sm font-medium sm:w-auto"
            >
              {marketing.heroRequestDemo} <span aria-hidden="true">→</span>
            </Link>
          </div>

          <CtaTrustBadges className="mt-4 lg:justify-start" />
        </div>

        <div className="nre-hero-visual flex w-full min-w-0 flex-col items-center justify-center lg:w-[46%]">
          <SlideMockup
            campaign={home.heroMockCampaign}
            weekly={home.heroMockWeekly}
            metrics={home.heroMetrics
              .map((metric, index) => ({ ...metric, value: HERO_SAMPLE_VALUES[index] ?? metric.value }))
              .filter((_, index) => [0, 1, 3, 4].includes(index))}
          />
          <p className="mt-3 text-xs text-ink-muted">Illustrative data · preview either report design</p>
        </div>
      </div>
    </section>
  );
}
