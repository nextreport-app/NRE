import Link from "next/link";
export function ReportAreaNavigation({
  current,
}: {
  current: "history" | "scheduled" | "automation";
}) {
  return (
    <nav aria-label="Report area" className="nre-report-area-nav mb-6">
      {[
        {
          key: "history",
          href: "/reports",
          label: "Report library",
          description: "Completed reports",
          path: "M4 5h16v15H4z M8 2v6 M16 2v6 M8 12h8 M8 16h5",
        },
        {
          key: "scheduled",
          href: "/reports?tab=scheduled",
          label: "Review & send",
          description: "Scheduled report drafts",
          path: "M4 4h16v16H4z M8 12l3 3 5-6",
        },
        {
          key: "automation",
          href: "/reports?tab=automation",
          label: "Schedules",
          description: "Recurring preparation",
          path: "M4 5h16v15H4z M8 2v6 M16 2v6 M8 12h3v3H8z",
        },
      ].map((item) => (
        <Link
          key={item.key}
          href={item.href}
          aria-current={current === item.key ? "page" : undefined}
        >
          <svg
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d={item.path} />
          </svg>
          <span>
            <strong>{item.label}</strong>
            <small>{item.description}</small>
          </span>
        </Link>
      ))}
    </nav>
  );
}
