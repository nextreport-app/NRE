import { REPORT_COPY_MANAGEMENT_ENABLED } from "@/lib/report-archives/features";
import Link from "next/link";
export function ReportAreaNavigation({
  current,
}: {
  current: "todo" | "history" | "scheduled" | "automation" | "archives";
}) {
  return (
    <nav aria-label="Report area" className="nre-report-area-nav mb-6">
      {[
        {key: "automation", href: "/reports?tab=automation", label: "Automate reports", compactLabel: "Automate", description: "Schedules and drafts", path: "M12 3v4 M12 17v4 M3 12h4 M17 12h4 M7 7l-3-3 M17 17l3 3 M7 17l-3 3 M17 7l3-3 M8 8h8v8H8z"},
        {
          key: "archives",
          href: "/reports?tab=archives",
          label: "Preserved copies",
          compactLabel: "Copies",
          description: "Saved and sent versions",
          path: "M4 5h16v5H4z M6 10v10h12V10 M10 14h4",
        },
        {
          key: "history",
          href: "/reports?tab=library",
          label: "Report library",
          compactLabel: "Library",
          description: "All completed reports",
          path: "M4 5h16v15H4z M8 2v6 M16 2v6 M8 12h8 M8 16h5",
        },
        {
          key: "todo",
          href: "/reports",
          label: "Report Desk",
          compactLabel: "Report Desk",
          description: "Today, overdue and upcoming",
          path: "M4 5h16v15H4z M8 2v6 M16 2v6 M8 12h3v3H8z",
        },
      ]
        .filter(item => item.key !== "archives" || REPORT_COPY_MANAGEMENT_ENABLED)
        .sort(
          (a, b) =>
            ["todo", "history", "automation", "archives"].indexOf(a.key) -
            ["todo", "history", "automation", "archives"].indexOf(b.key),
        )
        .map((item) => (
          <Link
            key={item.key}
            href={item.href}
            aria-label={item.label}
            aria-current={
              (current === "scheduled"
                ? "automation"
                : current) === item.key
                ? "page"
                : undefined
            }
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
              <strong><span className="nre-report-area-full">{item.label}</span><span className="nre-report-area-compact">{item.compactLabel}</span></strong>
              <small>{item.description}</small>
            </span>
          </Link>
        ))}
    </nav>
  );
}
