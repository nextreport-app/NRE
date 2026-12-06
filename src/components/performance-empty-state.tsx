import Link from "next/link";

/** Shared first-client setup card across the performance dashboards. */
export function PerformanceEmptyState({
  title,
  description,
  href = "/clients/new",
}: {
  title: string;
  description: string;
  href?: string;
}) {
  return (
    <section
      aria-label={title}
      className="nre-performance-empty mt-6 rounded-2xl border border-dash-border bg-dash-card p-6 sm:p-8"
    >
      <div className="flex flex-col items-start gap-5 sm:flex-row sm:gap-6">
        <span
          className="nre-performance-empty-icon flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
          aria-hidden="true"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 19V5m0 14h16M8 15l4-4 3 2 5-7" />
            <path d="M16 6h4v4" />
          </svg>
        </span>
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-dash-ink">{title}</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-dash-ink-secondary">
            {description}
          </p>
          <Link
            href={href}
            className="nre-performance-empty-cta mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold"
          >
            Add your first client <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
