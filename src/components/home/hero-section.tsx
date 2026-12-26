"use client";

import Link from "@/components/intent-link";
import { ReportPreviewFrame } from "@/components/marketing/report-preview-frame";
import { CtaTrustBadges } from "@/components/marketing/cta-trust-badges";
import { useSiteCopy } from "@/hooks/use-site-copy";
import { useHomeCopy } from "@/hooks/use-home-copy";
import { HERO_SAMPLE_VALUES } from "@/lib/marketing-report-sample";

/** All eight original illustrative metrics share one verified sample. */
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
  const { marketing } = useSiteCopy();
  const { home } = useHomeCopy();

  return (
    <section className="nre-hero-section bg-navy px-6 py-16 sm:py-24">
      <div className="nre-studio-hero-layout">
        <div className="nre-hero-copy">
          <div className="nre-studio-eyebrow">
            <span className="nre-studio-eyebrow-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M9 6h6M7.5 8.6l3 6.8m6-6.8-3 6.8" strokeLinecap="round" />
                <circle cx="6" cy="6" r="3" />
                <circle cx="18" cy="6" r="3" />
                <circle cx="12" cy="18" r="3" />
              </svg>
            </span>
            <span>{marketing.heroBadge}</span>
          </div>

          <h1 className="nre-studio-headline">
            {marketing.heroHeadlineAccent && marketing.heroHeadlineBefore !== undefined ? (
              <>
                <span className="nre-studio-title-lead">{marketing.heroHeadlineBefore}</span>
                <span className="nre-studio-accent">{marketing.heroHeadlineAccent}</span>
                <span className="nre-studio-title-tail">{marketing.heroHeadlineAfter}</span>
              </>
            ) : (
              marketing.heroHeadline
            )}
          </h1>

          <p className="nre-hero-subtitle">
            {marketing.heroSubtext}
          </p>

          <div className="nre-studio-hero-actions">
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

          <CtaTrustBadges className="nre-studio-hero-trust" />
        </div>

        <figure className="nre-hero-visual nre-studio-visual" aria-label="Illustrative reporting workspace">
          <div className="nre-studio-product-stage">
            <div className="nre-studio-product-backplate" aria-hidden="true" />
            <div className="nre-studio-data-card">
              <span className="nre-studio-data-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m8 12 3 3 5-6" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="12" r="9"/></svg></span>
              <div><p>One connected view</p><div className="nre-studio-sources"><span>Meta Ads</span><span>Facebook</span><span>Instagram</span></div></div>
            </div>
            <SlideMockup
              campaign={home.heroMockCampaign}
              weekly={home.heroMockWeekly}
              metrics={home.heroMetrics.map((metric, index) => ({ ...metric, value: HERO_SAMPLE_VALUES[index] ?? metric.value }))}
            />
            <div className="nre-studio-review-card">
              <span aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m8 12 3 3 5-6" strokeLinecap="round" strokeLinejoin="round"/><rect x="3" y="3" width="18" height="18" rx="5"/></svg></span>
              <div><p>Ready for your review</p><small>Approve every draft before sending.</small></div>
            </div>
          </div>
          <figcaption>Illustrative data · rates calculated from the figures shown</figcaption>
        </figure>
      </div>
    </section>
  );
}
