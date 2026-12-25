import "@/app/marketing-detail.css";
import { MarketingPageIcon } from "@/components/marketing/page-icon";
import { Breadcrumbs } from "@/components/breadcrumbs";
import Link from "next/link";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { PublicNav } from "@/components/public-nav";
import { BetaBanner } from "@/components/beta-banner";
import { JsonLd } from "@/components/json-ld";
import { MetaWalkthroughVideo } from "@/components/meta-walkthrough-video";
import {
  breadcrumbJsonLd,
  howToJsonLd,
  pageMetadata,
} from "@/lib/seo";
import { MARKETING_TRY_CTA_HEADLINE } from "@/lib/product-positioning";
import { META_LAUNCH_HERO_BADGE } from "@/lib/meta-launch-scope";

export const metadata: Metadata = pageMetadata({
  title: "How to create a Meta Ads report for a client",
  description:
    "Connect Meta Ads or upload a CSV, choose campaigns and metrics, then review your branded report. See how to schedule the next draft and approve delivery.",
  path: "/how-it-works",
});

const SETUP_STEPS = [
  {
    title: "Create your free trial account",
    body: "Start a 7-day trial. No credit card required.",
  },
  {
    title: "Add a client workspace",
    body: "Add the client’s name, currency, timezone and logo. Reuse their workspace for future reports.",
  },
] as const;

const REPORT_TYPES = [
  {
    title: "Weekly",
    icon: "reportWeekly",
    body: "A weekly overview with month-to-date totals and a 30-day chart.",
  },
  {
    title: "Monthly",
    icon: "reportMonthly",
    body: "Performance for one selected month or a month-by-month view across several months.",
  },
  {
    title: "Compare",
    icon: "reportCompare",
    body: "Compare the last 7 days with the previous 7 days, or choose two custom ranges.",
  },
  {
    title: "Daily",
    icon: "reportDaily",
    body: "Day-by-day performance across your selected dates.",
  },
  {
    title: "Breakdown",
    icon: "reportBreakdown",
    body: "Campaign performance by age, placement, location or platform, from the matching CSV or Meta API.",
  },
  {
    title: "Creative · Beta",
    icon: "reportCreative",
    body: "Compare ad-level performance with available images or video posters. CSV imports can use optional images supplied by Ad ID.",
  },
];

interface Step {
  title: string;
  body: string;
}

const WIZARD_STEPS: Step[] = [
  {
    title: "Import",
    body: "Choose your report type, then sync Meta through read-only API access or upload a CSV. The wizard shows the dates and columns you need.",
  },
  {
    title: "Campaigns & objectives",
    body: "Select campaigns for this deck and confirm each campaign’s primary result objective (leads, purchases, traffic, reach, and more).",
  },
  {
    title: "Review metrics",
    body: "Preview KPI chips on each campaign slide. Remove metrics you do not need or add extras from columns in your export.",
  },
  {
    title: "Generate report",
    body: "Check the dates and report type, then generate your report. Download a PowerPoint, save a Google Slides copy or share the report by link, WhatsApp or email.",
  },
];

const OUTPUTS = [
  {
    icon: "download",
    title: "Download as PowerPoint (.pptx)",
    description:
      "Editable slides with your branding, objective-based metrics and report summaries.",
  },
  {
    icon: "link",
    title: "Share a live browser link",
    description:
      "Clients open the report on any device. No PowerPoint install required.",
  },
  {
    icon: "cloud",
    title: "Save to Google Drive",
    description: "Save an editable Google Slides copy. Link sharing is off by default. Check who has access to the folder you choose.",
  },
  {
    icon: "contact",
    title: "Share via WhatsApp or Email",
    description: "Review recipients, add a note and send by email with an optional PowerPoint attachment, or open WhatsApp to share the link yourself.",
  },
] as const;

function ReportTypeRow({
  title,
  body,
  icon,
}: {
  title: string;
  body: string;
  icon: string;
}) {
  return (
    <li className="rounded-lg border border-navy-border bg-navy p-4 sm:p-5">
      <div className="nre-report-type-heading flex items-center gap-3">
        <MarketingPageIcon name={icon} />
        <h3 className="text-sm font-semibold text-white">{title}</h3>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{body}</p>
    </li>
  );
}

function StepRow({ number, step }: { number: number; step: Step }) {
  return (
    <div className="flex gap-4 rounded-lg border border-navy-border bg-navy-panel p-5 sm:gap-5">
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-orange text-sm font-bold text-navy"
        aria-hidden="true"
      >
        {number}
      </div>
      <div className="min-w-0">
        <h3 className="text-base font-semibold text-white">{step.title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
          {step.body}
        </p>
      </div>
    </div>
  );
}

export default async function HowItWorksPage() {
  const session = await auth();
  const loggedIn = !!session?.user;

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            breadcrumbJsonLd([
              { name: "Home", path: "/" },
              { name: "How It Works", path: "/how-it-works" },
            ]),
            howToJsonLd(
              "How to generate a Meta Ads client report with NextReport",
              "Generate a branded Meta Ads client report through read-only API sync or a day-wise CSV from Meta Ads Reporting.",
              WIZARD_STEPS.map(({ title, body }) => ({ name: title, text: body })),
            ),
          ],
        }}
      />
      <BetaBanner />
      <PublicNav loggedIn={loggedIn} />
      <main className="nre-marketing-detail nre-detail-workflow flex-1">
        <section className="nre-detail-hero border-b border-navy-border bg-navy px-6 py-14 sm:py-16">
          <div className="mx-auto max-w-3xl text-center">
            <Breadcrumbs current="How It Works" />
            <MarketingPageIcon name="workflow" />
            <p className="inline-block rounded-full border border-navy-border bg-navy-panel px-3 py-1 text-xs font-semibold uppercase tracking-wide text-accent-orange">
              {META_LAUNCH_HERO_BADGE}
            </p>
            <h1 className="mt-5 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              How to create a Meta Ads report for a client
            </h1>
            <p className="mt-4 text-lg leading-relaxed text-ink-secondary">
              Set up a client, connect Meta or upload a CSV, then review and
              share a branded report. Keep track of performance across
              Meta advertising and Facebook/Instagram social activity.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={loggedIn ? "/clients/new" : "/signup"}
                className="inline-flex rounded-md bg-accent-orange px-6 py-2.5 text-sm font-semibold text-navy hover:bg-accent-orange-hover"
              >
                {loggedIn ? "Add a client" : "Start free trial"}
              </Link>
              <Link
                href="#report-workflow"
                className="inline-flex rounded-md border border-navy-border px-6 py-2.5 text-sm font-semibold text-white hover:bg-navy-panel"
              >
                See the steps ↓
              </Link>
            </div>
          </div>
        </section>

        <div className="nre-guide-content mx-auto max-w-5xl space-y-12 px-6 py-12">
          <section className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start">
            <div>
              <h2 className="text-2xl font-semibold text-white">
                Before your first report
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                Two one-time steps — then every report reuses the same client
                and branding.
              </p>
            </div>
            <ol className="space-y-3">
              {SETUP_STEPS.map((step, i) => (
                <li
                  key={step.title}
                  className="flex gap-4 rounded-lg border border-navy-border bg-navy-panel p-5"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-accent-orange">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="text-base font-semibold text-white">
                      {step.title}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
                      {step.body}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section id="data-sources" className="nre-guide-section">
            <p className="nre-guide-eyebrow">Choose your data source</p>
            <h2>Connect Meta or bring your own CSV</h2>
            <div className="nre-guide-grid mt-6">
              <article className="nre-guide-card">
                <MarketingPageIcon name="cloud" />
                <h3>Sync from Meta</h3>
                <p>
                  Connect a Facebook profile, choose the client’s ad account and
                  fetch the selected reporting period through read-only API
                  access.
                </p>
              </article>
              <article className="nre-guide-card">
                <MarketingPageIcon name="download" />
                <h3>Upload a CSV</h3>
                <p>
                  Export from Ads Manager using the dates and columns shown in
                  the wizard. Monthly reports also accept validated campaign
                  totals.
                </p>
                <Link href="/help/download" className="nre-guide-text-link">
                  Follow the CSV export guide →
                </Link>
              </article>
            </div>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-white">
              Report types in the wizard
            </h2>
            <p className="mt-3 max-w-3xl text-sm text-ink-secondary">
              Choose the format that matches your client’s question. Creative
              reporting remains Beta.
            </p>
            <ul className="mt-6 grid gap-3 sm:grid-cols-2">
              {REPORT_TYPES.map((type) => (
                <ReportTypeRow key={type.title} {...type} />
              ))}
            </ul>
          </section>

          <section id="report-workflow" className="nre-guide-section">
            <p className="nre-guide-eyebrow">
              From data to a client-ready report
            </p>
            <h2 className="text-2xl font-semibold text-white">
              The reporting workflow
            </h2>
            <p className="mt-3 max-w-3xl text-sm text-ink-secondary">
              Check each <Link href="/help/objectives" className="text-accent">campaign objective</Link>{" "}
              and <Link href="/help/metrics" className="text-accent">review the metrics</Link>{" "}
              before generating the report. Breakdown and creative reports use fewer steps.
            </p>
            <div className="nre-guide-grid mt-6">
              {WIZARD_STEPS.map((step, i) => (
                <StepRow key={step.title} number={i + 1} step={step} />
              ))}
            </div>
          </section>

          <section>
            <h2 className="text-2xl font-semibold text-white">
              What you get after Generate
            </h2>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {OUTPUTS.map((output) => (
                <div
                  key={output.title}
                  className="flex gap-4 rounded-lg border border-navy-border bg-navy-panel p-5"
                >
                  <MarketingPageIcon name={output.icon} />
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      {output.title}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                      {output.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section id="reporting-desk" className="nre-guide-section scroll-mt-8">
            <p className="nre-guide-eyebrow">Keep the next send in sight</p>
            <h2>Keep every client report on track</h2>
            <div className="nre-guide-grid mt-6">
              {[
                ["See what is due", "Report Desk groups overdue, due-today and upcoming report tasks. Set the reporting frequency for each client and mark the task as sent when you are done."],
                ["Prepare drafts ahead of time", "Connect Meta Ads and schedule your next reports. Review each prepared draft before sending it to the client."],
                ["Make repeat sends easier", "Save client recipients, a reusable note and an attachment preference. Review them before each send. Copying a link does not mark a task complete."],
                ["Find your report history", "Report library keeps completed reports together by client. Open the latest report or expand the client's history to find older reports."],
              ].map(([title, body]) => <article className="nre-guide-card" key={title}><h3>{title}</h3><p>{body}</p></article>)}
            </div>
          </section>
          <section className="nre-guide-section">
            <p className="nre-guide-eyebrow">Between client updates</p>
            <h2>Spot the changes worth a closer look</h2>
            <div className="nre-guide-grid mt-6">
              <article className="nre-guide-card"><h3>Meta Ads performance</h3><p>Compare campaign results and costs across reporting periods. Review the evidence behind performance signals, record a change and come back to its follow-up window.</p></article>
              <article className="nre-guide-card"><h3>Budget monitoring</h3><p>Track actual spending against an approved monthly budget and see projected over- or underspend. Enable monitoring and owner alerts; campaign and budget changes remain in Ads Manager.</p></article>
            </div>
          </section>
          <section className="nre-guide-section"><p className="nre-guide-eyebrow">Website and organic search</p><h2>Understand traffic beyond your ads</h2><div className="nre-guide-grid mt-6"><article className="nre-guide-card"><h3>Google Analytics (GA4)</h3><p>Connect the client’s Google login, choose their GA4 property and compare website traffic, engagement and key events across periods.</p></article><article className="nre-guide-card"><h3>Google Search Console</h3><p>Choose the client’s verified site and review organic search clicks, impressions, queries and average position. These dashboards are independent of Google Ads.</p></article></div></section>
          <section id="compass" className="nre-guide-section scroll-mt-8">
            <p className="nre-guide-eyebrow">NextReport Compass · Beta</p>
            <h2>Your marketing performance, explained</h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">Ask what improved, what needs attention and where to focus next. Compass turns available Meta Ads, GA4 and Search Console dashboard data into a plain-language briefing, with supporting figures, reporting dates and source freshness.</p>
            <div className="nre-guide-grid mt-6">
              <article className="nre-guide-card"><h3>Ask Compass</h3><p>Choose a client and compare the last 7 or 30 completed days. Explore recorded changes and practical next checks, then open the source dashboard to investigate. Saved decisions help you revisit earlier changes.</p></article>
              <article className="nre-guide-card"><h3>Let the daily briefing come to you</h3><p>Enable a daily email for each client, choose a local time and timezone, and receive the briefing at your account email. Eligible connected sources refresh when needed. Delivery follows the background runner and may arrive after your selected time; pause it anytime.</p></article>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-ink-secondary">Daily delivery is off until you enable it and does not email your clients. Missing or delayed data is labelled. Compass does not change campaigns, prove what caused a result or infer profit from marketing activity. Social and CRM data are not part of Compass yet.</p>
          </section>
          <section id="social-stats" className="nre-guide-section scroll-mt-8">
            <p className="nre-guide-eyebrow">Facebook and Instagram</p>
            <h2>Understand the content behind the numbers</h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">Connect a managed Facebook Page and its linked Instagram professional account. Social Stats shows supported activity metrics and comparisons, while Content explorer lets you browse posts, reels and available Stories. Add themes to organise the content you want to learn from.</p>
            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">Availability depends on Meta permissions, account type and metric support. Personal accounts and historical Stories are not supported. Missing measurements are shown as unavailable.</p>
          </section>
          <section id="content-coach" className="nre-guide-section scroll-mt-8">
            <p className="nre-guide-eyebrow">Content Coach · Beta</p>
            <h2>Plan one change. Publish. Learn from the result.</h2>
            <ol className="mt-6 space-y-3">
              {[
                ["Start with enough evidence", "Load comparable content in Social Stats. Coach looks for a useful pattern and explains when there is not enough evidence to recommend a test."],
                ["Save a focused plan", "Choose a goal, add your business context and confirm one change. Optional AI help drafts a hook, caption, content steps and call to action. The saved experiment keeps its comparison baseline."],
                ["Publish and link your post", "Publish on Facebook or Instagram yourself, then link that new post in Coach. Automatic capture is scheduled for its comparable-age review window; you can pause it if needed."],
                ["Review what was recorded", "Coach attempts to save the measurement and shows in-app reminders. Optional owner emails can remind you when the window opens and when a measurement is ready or missed. Add your learning and confirm the final review."],
              ].map(([title, body], index) => <li className="nre-guide-card" key={title}><h3>{index + 1}. {title}</h3><p>{body}</p></li>)}
            </ol>
            <p className="mt-4 text-sm leading-relaxed text-ink-secondary">An observed difference is not proof that your change caused it. Missing data, limited evidence or a missed capture window can produce an inconclusive review. Coach does not publish content or make final reviews automatically.</p>
          </section>
          <p className="text-center text-sm text-ink-secondary">Meta reporting is available now. Google Ads and TikTok Ads reporting are coming soon.</p>
          <section className="nre-guide-section nre-guide-video">
            <div>
              <p className="nre-guide-eyebrow">Prefer a walkthrough?</p>
              <h2>Watch the CSV-to-report workflow</h2>
              <p className="mt-3 text-sm text-ink-secondary">
                Follow an export from Ads Manager through to generating and
                sharing a report.
              </p>
            </div>
            <div className="mt-6">
              <MetaWalkthroughVideo showChapters={false} showStepGuide />
            </div>
          </section>
        </div>

        <section className="border-t border-navy-border bg-navy-panel px-6 py-16 text-center">
          <h2 className="text-2xl font-semibold text-white sm:text-3xl">
            {MARKETING_TRY_CTA_HEADLINE}
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-sm text-ink-secondary">
            Start a free 7-day trial — or book a demo if you want us to walk
            through your Meta workflow first.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href={loggedIn ? "/clients" : "/signup"}
              className="inline-block rounded-md bg-accent-orange px-6 py-3 text-sm font-semibold text-navy hover:bg-accent-orange-hover"
            >
              {loggedIn ? "Go to My Clients" : "Start free trial"}
            </Link>
            <Link
              href="/book-demo"
              className="inline-block rounded-md border border-navy-border px-6 py-3 text-sm font-semibold text-white hover:bg-navy"
            >
              Book a demo
            </Link>
          </div>
        </section>
      </main>
    </>
  );
}
