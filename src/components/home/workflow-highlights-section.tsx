import Link from "next/link";

const workflows = [
  {
    name: "NextReport Compass · Beta",
    title: "Know what changed and where to focus",
    description: "Ask about your client’s marketing performance and get plain-language answers backed by available Meta Ads, GA4 and Search Console data.",
    points: ["See improvements, concerns and practical next checks", "Check the figures, reporting dates and source freshness", "Get an optional daily briefing at your chosen local time", "Briefings go to your account email; pause them anytime"],
    href: "/how-it-works#compass",
    link: "Explore Compass and daily briefings",
  },
  {
    name: "Report Desk",
    title: "Know which report to send next",
    description: "Start with a clear list of clients to report to, instead of trying to remember when you last sent an update.",
    points: ["Overdue, due-today and upcoming reports in one place", "Weekly, fortnightly, monthly or custom maintenance tasks", "Separate tasks for different reporting needs", "Confirmed sends advance the right task; eligible mistakes can be undone"],
    href: "/how-it-works#reporting-desk",
    link: "See the reporting workflow",
  },
  {
    name: "Social Stats",
    title: "See what your audience responds to",
    description: "Bring Facebook Page and Instagram professional-account activity into view alongside your paid advertising workflow.",
    points: ["Compare supported reach, views and engagement metrics", "Explore posts, reels and available Stories", "Organise content by theme and spot patterns", "Keep missing data visible rather than guessing results"],
    href: "/how-it-works#social-stats",
    link: "Explore Social Stats",
  },
  {
    name: "Content Coach · Beta",
    title: "Give your next post a clear purpose",
    description: "Use the evidence from your content to plan one focused change, draft an idea and learn from the post you actually publish.",
    points: ["AI help with hooks, captions, content steps and calls to action", "Saved experiments with a fixed comparison baseline", "Automatic metric capture for the post you link", "In-app reminders and optional owner emails for review"],
    href: "/how-it-works#content-coach",
    link: "Meet Content Coach",
  },
] as const;

export function WorkflowHighlightsSection() {
  return (
    <section className="border-y border-navy-border bg-navy-panel/40 px-6 py-16 sm:py-20" aria-labelledby="workflow-highlights-title">
      <div className="mx-auto max-w-6xl">
        <h2 id="workflow-highlights-title" className="text-center text-2xl font-semibold text-white sm:text-3xl">
          Stay organised between client reports
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-sm leading-relaxed text-ink-secondary sm:text-base">
          Understand performance with Compass, keep reporting dates in view, and plan your next content test.
        </p>
        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          {workflows.map(workflow => (
            <article key={workflow.name} className="flex min-w-0 flex-col rounded-xl border border-navy-border bg-navy p-6">
              <p className="text-sm font-semibold text-accent-orange">{workflow.name}</p>
              <h3 className="mt-3 text-xl font-semibold text-white">{workflow.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-ink-secondary">{workflow.description}</p>
              <ul className="mb-6 mt-5 space-y-3 text-sm leading-relaxed text-ink-secondary">
                {workflow.points.map(point => <li key={point} className="flex gap-2"><span aria-hidden="true" className="text-accent">✓</span><span>{point}</span></li>)}
              </ul>
              <Link href={workflow.href} className="mt-auto inline-flex min-h-11 items-center text-sm font-semibold text-accent-orange hover:underline">
                {workflow.link} →
              </Link>
            </article>
          ))}
        </div>
        <p className="mx-auto mt-6 max-w-3xl text-center text-sm leading-relaxed text-ink-muted">
          Meta reporting, GA4 and Search Console dashboards are available now. Google Ads and TikTok Ads reporting are coming soon.
          Coach depends on available Meta metrics and permissions; it does not publish content automatically or prove that a change caused better results.
        </p>
      </div>
    </section>
  );
}
