import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { PublicNav } from "@/components/public-nav";
import { BetaBanner } from "@/components/beta-banner";
import { auth } from "@/lib/auth";

// These are explicitly labelled placeholder examples, not published customer evidence.
export const metadata = pageMetadata({ title: "Example reporting workflows", description: "Illustrative NextReport reporting workflows. Customer case studies are not yet published.", path: "/case-studies", noIndex: true });

const CASE_STUDIES = [
  {
    title: "Preparing weekly reports for 30 clients",
    summary:
      "A freelance media buyer imports Meta Ads data from a CSV, reviews the generated slides and sends each client a report link.",
    metrics: [
      { label: "Time per report", before: "~45 min", after: "~5 min" },
      { label: "Reports per week", before: "30", after: "30 (same volume, less stress)" },
      { label: "Client delivery", before: "Email attachment", after: "Share link + optional Slides" },
    ],
    note: "Time estimates depend on the amount of review each report needs.",
  },
  {
    title: "Using one agency brand across client reports",
    summary:
      "A four-person agency uses the same cover design, logo and review process for every client presentation.",
    metrics: [
      { label: "Brand consistency", before: "Analyst-dependent", after: "Agency template and logo" },
      { label: "Onboarding new analyst", before: "2–3 weeks", after: "Same-day with wizard" },
      { label: "Platforms", before: "Manual Meta exports", after: "Branded Meta Ads reports" },
    ],
    note: "The team reviews each report before sending it to the client.",
  },
];

export default async function CaseStudiesPage() {
  const session = await auth();

  return (
    <>
      <BetaBanner />
      <PublicNav loggedIn={!!session?.user} />
      <main className="mx-auto max-w-3xl flex-1 px-6 py-16">
        <Link href="/" className="text-sm text-accent hover:underline">
          ← Back to NextReport
        </Link>
        <h1 className="mt-6 text-3xl font-semibold text-white">Example reporting workflows</h1>
        <p className="mt-3 text-sm text-ink-secondary">
          These examples illustrate how agencies could use NextReport. The figures are hypothetical.
        </p>

        <div className="mt-10 space-y-10">
          {CASE_STUDIES.map((study) => (
            <article key={study.title} className="rounded-xl border border-navy-border bg-navy-panel p-6">
              <h2 className="text-xl font-semibold text-white">{study.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{study.summary}</p>
              <dl className="mt-6 grid gap-3 sm:grid-cols-3">
                {study.metrics.map((m) => (
                  <div key={m.label} className="rounded-lg border border-navy-border bg-navy px-3 py-3">
                    <dt className="text-xs uppercase tracking-wide text-ink-muted">{m.label}</dt>
                    <dd className="mt-1 text-sm text-white">
                      {m.before} → <span className="text-accent">{m.after}</span>
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 text-xs italic text-ink-muted">{study.note}</p>
            </article>
          ))}
        </div>

        <p className="mt-12 text-sm text-ink-secondary">
          Want to be featured?{" "}
          <a href="mailto:hello@nextreport.net?subject=Case%20study" className="text-accent hover:underline">
            Email hello@nextreport.net
          </a>
        </p>
      </main>
    </>
  );
}
