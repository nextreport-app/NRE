import "@/app/marketing-detail.css";
import { MarketingPageIcon } from "@/components/marketing/page-icon";
import { Breadcrumbs } from "@/components/breadcrumbs";
import type { Metadata } from "next";
import { publicPageSession } from "@/lib/public-page-session";
import { prisma } from "@/lib/prisma";
import { getSubscriptionStatus } from "@/lib/subscription";
import { PublicNav } from "@/components/public-nav";
import { BetaBanner } from "@/components/beta-banner";
import { CurrencyPricing } from "@/components/currency-pricing";
import { PricingCurrencyBanner } from "@/components/pricing-currency-banner";
import { PricingComparisonTable } from "@/components/pricing/pricing-comparison-table";
import { JsonLd } from "@/components/json-ld";
import { breadcrumbJsonLd, faqPageJsonLd, pageMetadata } from "@/lib/seo";
import { PRICING_FAQS } from "@/lib/pricing-faq";

export const metadata: Metadata = pageMetadata({
  title: "Meta Ads reporting plans and pricing",
  description:
    "Compare monthly and annual plans for 10, 50 or 100 client workspaces. See what’s included in the 7-day trial and how billing works.",
  path: "/pricing",
});

export default async function PricingPage() {
  const session = await publicPageSession();
  const loggedIn = !!session?.user;
  const user = session?.user?.id ? await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { email: true, emailVerified: true, planId: true, trialEndsAt: true, paidThrough: true },
  }) : null;
  const managePlan = !!user && (getSubscriptionStatus(user).isSubscribed || !!(user.paidThrough && user.paidThrough > new Date()));

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            breadcrumbJsonLd([
              { name: "Home", path: "/" },
              { name: "Pricing", path: "/pricing" },
            ]),
            faqPageJsonLd(PRICING_FAQS.map((faq) => ({ question: faq.q, answer: faq.a }))),
          ],
        }}
      />
      <BetaBanner />
      <PublicNav loggedIn={loggedIn} />
      <main className="nre-marketing-detail nre-detail-pricing mx-auto w-full max-w-6xl flex-1 px-6 py-16">
        <Breadcrumbs current="Pricing" />
        <div className="nre-detail-intro text-center">
          <MarketingPageIcon name="pricing" />
          <h1 className="text-3xl font-semibold text-white sm:text-4xl">A plan for every client roster</h1>
        </div>

        <p className="mt-4 text-center text-sm leading-relaxed text-ink-muted">
          7-day free trial · 3 clients, 10 reports · No credit card required
        </p>

        <p className="mx-auto mt-4 max-w-2xl text-center text-sm leading-relaxed text-ink-secondary">
          Every paid plan includes branded Meta reports, Report Desk, scheduled drafts,
          Compass in Beta with optional daily owner briefings, performance and budget monitoring, GA4 and Search Console dashboards, Facebook/Instagram Social Stats, and Content Coach in Beta.
          Choose by client count, with the same core workflow on every plan.
        </p>

        <PricingCurrencyBanner />

        <CurrencyPricing managePlan={managePlan} loggedIn={loggedIn} userEmail={session?.user?.email} userName={session?.user?.name} />

        <PricingComparisonTable />

        <p className="mx-auto mt-5 max-w-3xl text-center text-sm leading-relaxed text-ink-secondary">
          Compass explains available Meta Ads, GA4 and Search Console data. Daily briefing emails are optional, go to your account email and can be paused anytime.
          Coach can draft ideas, save experiments and capture linked-post metrics during the review window.
          Owner email reminders are optional; publishing and final reviews stay in your hands.
          Social data depends on supported accounts, permissions and available Meta metrics.
          Custom templates and creative reporting are in Beta. Google Ads and TikTok Ads reporting are coming soon.
        </p>

        <p className="mx-auto mt-10 max-w-xl text-center text-sm text-ink-muted">
          Running a larger agency?{" "}
          <a href="mailto:hello@nextreport.net" className="text-accent hover:underline">
            Email us
          </a>{" "}
          for more than 100 clients, high-volume reporting, or custom onboarding.
        </p>

        <div className="nre-pricing-faq mt-20">
          <h2 className="text-center text-2xl font-semibold text-white">Frequently Asked Questions</h2>

          <div className="mx-auto mt-8 max-w-2xl space-y-3">
            {PRICING_FAQS.map((faq) => (
              <details
                key={faq.q}
                className="group rounded-lg border border-navy-border bg-navy-panel p-4 open:pb-4"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium text-white">
                  {faq.q}
                  <span className="ml-4 text-ink-muted transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-ink-secondary">{faq.a}</p>
              </details>
            ))}
          </div>
        </div>
      </main>
    </>
  );
}
