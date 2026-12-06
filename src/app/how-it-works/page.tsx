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
  HOW_IT_WORKS_STEPS_SCHEMA,
  pageMetadata,
} from "@/lib/seo";
import { MARKETING_TRY_CTA_HEADLINE } from "@/lib/product-positioning";
import { META_LAUNCH_HERO_BADGE } from "@/lib/meta-launch-scope";

export const metadata: Metadata = pageMetadata({
  title: "How It Works — Meta Ads Report Wizard",
  description:
    "Connect Meta or upload a CSV for branded reports. Compare account performance, monitor budgets, view GA4 website traffic and schedule drafts for review.",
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
    body: "Performance for your selected calendar month.",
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
    body: "Creative performance reporting is in Beta while we refine the workflow.",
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
    body: "Confirm dates and report type, then generate. Download .pptx (PowerPoint or Google Slides), share a live link, save to Google Drive, or send via WhatsApp or email.",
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
    description: "Upload the deck to your folder and share from Drive.",
  },
  {
    icon: "contact",
    title: "Share via WhatsApp or Email",
    description: "One click from the generate screen after the deck is ready.",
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
              HOW_IT_WORKS_STEPS_SCHEMA,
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
              How NextReport works
            </h1>
            <p className="mt-4 text-lg leading-relaxed text-ink-secondary">
              Set up a client, connect Meta or upload a CSV, then review and
              share a branded report. Keep track of performance across
              advertising, website traffic, search and social.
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
              Select campaigns, check the relevant metrics and review before
              generating. Breakdown and creative flows use fewer steps.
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
          <section className="nre-guide-section">
            <p className="nre-guide-eyebrow">Between reports</p>
            <h2>Keep an eye on the whole picture</h2>
            <div className="nre-guide-grid mt-6">
              {[
                [
                  "Ads & budgets",
                  "Compare campaign results and costs. Fetch Meta budgets and track monthly spending with optional email alerts.",
                ],
                [
                  "Website & search",
                  "Connect GA4 and Search Console to understand visitor activity, search clicks and visibility.",
                ],
                [
                  "Social performance",
                  "See Facebook Page and Instagram content performance, engagement and available audience metrics.",
                ],
                [
                  "Reporting on a schedule",
                  "Prepare recurring Meta report drafts. Review and approve each draft before sending it to clients.",
                ],
              ].map(([title, body]) => (
                <article className="nre-guide-card" key={title}>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </article>
              ))}
            </div>
          </section>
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
