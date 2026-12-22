import Link from "next/link";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { PublicNav } from "@/components/public-nav";
import { BetaBanner } from "@/components/beta-banner";
import { pageMetadata } from "@/lib/seo";
import { ABOUT_OPERATIONS_PROOF, PRODUCT_DIFFERENTIATOR_LINE } from "@/lib/product-positioning";
import { WhatsAppChatLink } from "@/components/whatsapp-chat-link";
import { AboutHeroVisual } from "@/components/about/about-hero-visual";
import { AboutStoryDivider } from "@/components/about/about-story-divider";

export const metadata: Metadata = pageMetadata({
  title: "About — Built for Agency Reporting",
  description:
    "Meet NextReport: branded Meta reports, recurring reporting workflows, Compass performance briefings and Content Coach for agencies and freelancers.",
  path: "/about",
});

const STORY_SECTIONS: { heading: string; paragraphs: string[] }[] = [
  {
    heading: "Good client work deserves a clearer reporting workflow",
    paragraphs: [
      "Running client accounts means more than making a deck. There are results to check, reporting dates to remember, updates to send and new ideas to try. When those jobs live in separate places, small tasks become a lot of chasing.",
      "We started with a familiar agency problem: rebuilding the same branded Meta Ads report every week. NextReport turns a read-only Meta connection or an Ads Manager CSV into a report you can check, edit and share.",
      "Today, that report sits inside a broader workflow for agencies and freelancers: organise client reporting, understand performance between updates, and learn from your Facebook and Instagram content.",
    ],
  },
  {
    heading: "From the first import to the next reporting date",
    paragraphs: [
      PRODUCT_DIFFERENTIATOR_LINE,
      "Choose weekly, monthly, comparison, daily, audience breakdown or creative reporting. Review the numbers and AI-written commentary, add your branding, then share PowerPoint, Google Slides or a browser link. Creative reporting and custom templates remain in Beta.",
      "Reporting Desk shows what is overdue, due today and coming up. Give each client the routines they need, prepare drafts ahead of time, and review before sending. Saved recipients make repeat delivery easier, while preserved report copies keep a reviewed version available within your retention period.",
    ],
  },
  {
    heading: "Know what to look at between reports",
    paragraphs: [
      "The Meta Ads dashboard helps you compare campaign results and costs. Performance signals highlight changes worth checking, and budget monitoring flags projected over- or underspend against the monthly budget you approve. You make campaign changes in Ads Manager; NextReport does not make them for you.",
      "NextReport Compass, in Beta, helps you ask what changed, what is working and where to investigate across available Meta Ads, GA4 and Search Console data. Each answer keeps its supporting figures, dates and data limits visible.",
      "You can also opt in to a daily Compass briefing for each client, delivered to your account email at your chosen local time and timezone. Connected sources refresh when needed, and you can pause delivery anytime. It keeps you informed without automatically emailing your clients or changing their campaigns.",
      "Social Stats brings supported Facebook Page and Instagram professional-account metrics into view. Explore posts, reels and available Stories, organise content by theme, and see what the available evidence can tell you.",
    ],
  },
  {
    heading: "Turn a content idea into something you can learn from",
    paragraphs: [
      "Content Coach, currently in Beta, helps you choose one change to test and draft a hook, caption, content steps and call to action. Save the plan and its baseline, publish on Meta, then link the actual post to your experiment.",
      "Coach attempts to capture that post’s metrics during a comparable-age review window and preserves the measurement for later. In-app reminders and optional owner emails help bring you back to the review. You record what changed and confirm the final outcome.",
      "Missing metrics stay missing. Limited evidence can mean an inconclusive result, and an observed improvement does not prove the change caused it. We would rather show those limits clearly than offer false certainty.",
    ],
  },
  {
    heading: "Built for people who do the work",
    paragraphs: [
      "We are a small team combining product, engineering and agency workflow experience. We focus on trustworthy numbers, useful client deliverables and fewer repetitive steps, whether you work alone or manage a larger client roster.",
      "Meta Ads reporting, GA4 and Search Console dashboards, and Facebook/Instagram social tools are available now. Google Ads and TikTok Ads reporting are coming soon. Start with a free trial, or ask us to walk through the workflow with you.",
    ],
  },
];

const STATS = [
  "Meta Ads reporting + Facebook/Instagram Social Stats",
  "Recurring reporting and reviewed delivery",
  "Compass briefings + Content Coach · Beta",
];

export default async function AboutPage() {
  const session = await auth();
  const loggedIn = !!session?.user;

  return (
    <>
      <BetaBanner />
      <PublicNav loggedIn={loggedIn} />
      <main className="flex-1">
        <section className="relative overflow-hidden bg-navy px-6 py-16 sm:py-24">
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-accent-orange/[0.06] via-transparent to-transparent"
            aria-hidden
          />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2 lg:gap-16">
            <div className="text-center lg:text-left">
              <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-[2.75rem] lg:leading-tight">
                A small team obsessed with agency reporting
              </h1>
              <p className="mt-5 text-base leading-relaxed text-ink-secondary sm:text-lg">
                We automate the branded Meta deck — so strategists spend time on strategy, not slide formatting.
              </p>
            </div>
            <AboutHeroVisual />
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-6 pb-4 pt-16">
          {STORY_SECTIONS.map((section, index) => (
            <div key={section.heading}>
              {index > 0 ? <AboutStoryDivider /> : null}
              <article className="border-l-2 border-accent-orange/25 pl-6 sm:pl-8">
                <h2 className="text-2xl font-semibold text-accent-orange">{section.heading}</h2>
                <div className="mt-4 space-y-4 text-sm leading-relaxed text-ink-secondary sm:text-[15px]">
                  {section.paragraphs.map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                </div>
              </article>
            </div>
          ))}
        </section>

        <section className="px-6 pb-16 pt-8">
          <div className="mx-auto max-w-3xl rounded-2xl border border-navy-border bg-navy-panel p-8 shadow-[0_20px_60px_-30px_rgba(0,0,0,0.45)] sm:p-10">
            <h2 className="text-xl font-semibold text-white">{ABOUT_OPERATIONS_PROOF.headline}</h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">{ABOUT_OPERATIONS_PROOF.body}</p>
            <ul className="mt-4 flex flex-wrap gap-3">
              {ABOUT_OPERATIONS_PROOF.stats.map((stat) => (
                <li
                  key={stat}
                  className="rounded-full border border-navy-border bg-navy px-3 py-1 text-xs font-medium text-ink-secondary"
                >
                  {stat}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="px-6 py-8">
          <div className="mx-auto max-w-5xl overflow-hidden rounded-2xl border border-navy-border bg-navy-panel p-8 sm:p-10">
            <div
              className="pointer-events-none -mx-8 -mt-8 mb-6 h-1 bg-gradient-to-r from-accent-orange/80 via-accent-orange/30 to-transparent sm:-mx-10 sm:-mt-10"
              aria-hidden
            />
            <h2 className="text-2xl font-semibold text-accent-orange">Our mission</h2>
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-ink-secondary">
              Give small and mid-size agencies the reporting speed larger shops buy with headcount — starting with Meta
              Ads CSV reporting. Less
              formatting, more strategy.
            </p>
          </div>
        </section>

        <section className="px-6 py-16">
          <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 sm:grid-cols-3">
            {STATS.map((s) => (
              <div key={s} className="rounded-xl border border-navy-border bg-navy-panel p-6 text-center">
                <p className="text-base font-semibold text-white">{s}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-navy-panel px-6 py-16 text-center">
          <h2 className="text-2xl font-semibold text-white sm:text-3xl">Ready to save time on reporting?</h2>
          <p className="mx-auto mt-3 max-w-lg text-sm text-ink-muted">
            Questions?{" "}
            <Link href="/contact" className="text-accent hover:underline">
              Contact us
            </Link>{" "}
            or{" "}
            <WhatsAppChatLink className="text-accent underline hover:no-underline" />.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href={loggedIn ? "/clients" : "/signup"}
              className="inline-block rounded-md bg-accent-orange px-6 py-3 text-sm font-semibold text-navy hover:bg-accent-orange-hover"
            >
              {loggedIn ? "Go to Dashboard" : "Start free trial"}
            </Link>
            <Link
              href="/help/download"
              className="inline-block rounded-md border border-navy-border px-6 py-3 text-sm font-medium text-white hover:bg-navy"
            >
              CSV export guide
            </Link>
          </div>
        </section>
      </main>
    </>
  );
}
