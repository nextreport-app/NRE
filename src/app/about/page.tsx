import Link from "next/link";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { PublicNav } from "@/components/public-nav";
import { BetaBanner } from "@/components/beta-banner";
import { JsonLd } from "@/components/json-ld";
import { organizationPageJsonLd, pageMetadata } from "@/lib/seo";
import { ABOUT_OPERATIONS_PROOF, PRODUCT_DIFFERENTIATOR_LINE } from "@/lib/product-positioning";
import { WhatsAppChatLink } from "@/components/whatsapp-chat-link";
import { AboutHeroVisual } from "@/components/about/about-hero-visual";
import { AboutStoryDivider } from "@/components/about/about-story-divider";

export const metadata: Metadata = pageMetadata({
  title: "About our team and reporting tools",
  description:
    "Learn why we built NextReport for agencies and freelancers, how we handle Meta Ads data and what you control before a client receives a report.",
  path: "/about",
});

const STORY_SECTIONS: { heading: string; paragraphs: string[] }[] = [
  {
    heading: "It started with a weekly reporting problem",
    paragraphs: [
      "Every week, agency teams had to export the same campaign data, copy figures into a branded deck and check every slide before a client call. A last-minute date change meant doing much of that work again.",
      "We built NextReport to turn a read-only Meta Ads connection or an Ads Manager CSV into a draft. You choose the campaigns, check the figures and decide what the client sees.",
    ],
  },
  {
    heading: "From the first import to the next reporting date",
    paragraphs: [
      PRODUCT_DIFFERENTIATOR_LINE,
      "Choose weekly, monthly, comparison, daily, audience breakdown or creative reporting. Review the numbers and AI-written commentary, add your branding, then share PowerPoint, Google Slides or a browser link. Creative reporting and custom templates remain in Beta.",
      "Report Desk shows what is overdue, due today and coming up. Set report tasks for each client, prepare drafts ahead of time, and review before sending. Saved recipients make repeat delivery easier, and Report library keeps your completed reports together.",
    ],
  },
  {
    heading: "What stays in your hands",
    paragraphs: [
      "A scheduled report starts as a draft. You check the dates, commentary and recipients, approve the report and choose Send. A Google Drive export stays private unless you enable link sharing.",
      "Budget alerts flag possible overspend or underspend. You make any campaign changes in Ads Manager. Optional daily Compass briefings go to your own inbox.",
    ],
  },
  {
    heading: "How we explain the numbers",
    paragraphs: [
      "Compass (Beta) shows the dates and figures behind its answers about Meta Ads, Google Analytics 4 and Search Console. If a source is missing, you can see what the answer covers.",
      "Social Stats helps you review Facebook and Instagram content. With Content Coach (Beta), you can plan one change, link the published post and compare results at a similar age. A better result alone cannot tell you what caused it.",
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
      <JsonLd data={organizationPageJsonLd("/about")} />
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
                Why we built NextReport
              </h1>
              <p className="mt-5 text-base leading-relaxed text-ink-secondary sm:text-lg">
                We’re a small team helping agencies and freelancers spend less time rebuilding slides and more time explaining results to clients.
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
              We want every agency to be able to show a client where a number came from and what it means.{" "}
              <Link href="/help/metrics" className="text-accent">Explore the metric guide</Link>{" "}
              or <Link href="/how-it-works" className="text-accent">see how a report is prepared</Link>.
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
