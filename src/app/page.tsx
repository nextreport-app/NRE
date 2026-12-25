import "./homepage-studio.css";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { PublicNav } from "@/components/public-nav";
import { BetaBanner } from "@/components/beta-banner";
import { JsonLd } from "@/components/json-ld";
import { HOME_JSON_LD, pageMetadata } from "@/lib/seo";
import dynamic from "next/dynamic";
import { HeroSection } from "@/components/home/hero-section";
import { HowItWorksSection } from "@/components/home/how-it-works-section";

const MetaWalkthroughPromoSection = dynamic(
  () => import("@/components/home/meta-walkthrough-promo-section").then((m) => m.MetaWalkthroughPromoSection),
  {
    loading: () => (
      <section className="border-y border-navy-border bg-navy-panel/40 px-6 py-16 sm:py-20" aria-hidden="true">
        <div className="mx-auto h-48 max-w-3xl animate-pulse rounded-lg bg-navy-border/30 sm:h-56" />
      </section>
    ),
  },
);
import { WorkflowHighlightsSection } from "@/components/home/workflow-highlights-section";
import { FeaturesSection } from "@/components/home/features-section";
import { ReportPreviewSection } from "@/components/home/report-preview-section";
import { SampleReportSection } from "@/components/home/sample-report-section";
import { LeadCaptureSection } from "@/components/home/lead-capture-section";
import { TestimonialsSection } from "@/components/home/testimonials-section";
import { TryNextReportCtaSection } from "@/components/home/try-next-report-cta-section";

export const metadata = pageMetadata({
  title: "Meta Ads Reporting & Budget Alerts",
  description:
    "Branded Meta Ads reports, reporting tasks, Compass performance answers, optional daily briefings and Content Coach. Start a 7-day free trial.",
  path: "/",
  keywords: [
    "meta ads weekly report template automation",
    "agency client reporting powerpoint",
    "meta ads csv to ppt",
    "automated client reporting",
  ],
});

export default async function Home() {
  const session = await auth();
  const loggedIn = !!session?.user;

  return (
    <>
      <JsonLd data={HOME_JSON_LD} />
      <BetaBanner />
      <PublicNav loggedIn={loggedIn} />
      <main className="nre-homepage nre-homepage-studio flex-1">
        <HeroSection loggedIn={loggedIn} />
        <SampleReportSection />
        <MetaWalkthroughPromoSection />
        <HowItWorksSection />
        <section aria-label="Platform connections" className="border-y border-navy-border bg-navy-panel/30 px-6 py-6">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
            <div><h2 className="text-base font-semibold text-ink">Built around Meta Ads, Facebook and Instagram</h2><p className="mt-1 text-sm text-ink-secondary">Connect Meta Ads or upload a CSV for reports. Connect managed Facebook Pages and linked Instagram professional accounts for Social Stats and Coach.</p></div>
            <Link href="/how-it-works#data-sources" className="max-md:inline-flex max-md:min-h-11 max-md:items-center text-sm font-semibold text-accent hover:underline">See how connections work →</Link>
          </div>
        </section>
        <FeaturesSection />
        <WorkflowHighlightsSection />
        <ReportPreviewSection />
        <TestimonialsSection />
        <LeadCaptureSection />
        <TryNextReportCtaSection loggedIn={loggedIn} />
      </main>
    </>
  );
}
