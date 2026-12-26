"use client";
import { memo, useState, useSyncExternalStore } from "react";
import { useNearViewport } from "@/hooks/use-near-viewport";
import { websiteNumber } from "@/lib/website-dashboard/format";
import type {
  WebsiteMetric,
  WebsiteMetrics,
} from "@/lib/website-dashboard/model";
let websiteDate: Intl.DateTimeFormat | undefined;
function detailDate(value: string | undefined) {
  if (!value) return "—";
  const iso = value.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
  const date = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  websiteDate ??= new Intl.DateTimeFormat("en", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
  return websiteDate.format(date);
}
export const WEBSITE_DETAIL_COLUMNS: Array<[WebsiteMetric, string]> = [
  ["sessions", "Sessions"],
  ["activeUsers", "Active users"],
  ["eventCount", "Event count"],
  ["totalUsers", "Users"],
  ["newUsers", "New users"],
  ["screenPageViews", "Views"],
  ["engagedSessions", "Engaged sessions"],
  ["engagementRate", "Engagement"],
  ["bounceRate", "Bounce rate"],
  ["keyEvents", "Key events"],
  ["sessionKeyEventRate", "Key event rate"],
  ["averageSessionDuration", "Avg. session"],
];
export function formatWebsiteMetric(
  key: WebsiteMetric,
  value: number | null | undefined,
) {
  if (value == null) return "—";
  if (key === "averageSessionDuration") {
    const seconds = Math.round(value);
    return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  }
  return (
    websiteNumber.format(
      key.endsWith("Rate") ? value * 100 : value,
    ) + (key.endsWith("Rate") ? "%" : "")
  );
}
// Follow Tailwind's sm breakpoint, including when the device rotates.
// Only build the hundreds of cells for the layout that can be seen.
const tableLayout = "(min-width: 40rem)";
function watchLayout(onChange: () => void) {
  const media = window.matchMedia(tableLayout);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
const readLayout = () => window.matchMedia(tableLayout).matches;
const serverLayout = () => null;

function MoreMetrics({ row }: { row: Partial<WebsiteMetrics> }) {
  const [opened, setOpened] = useState(false);
  return (
    <details
      className="mt-3 border-t border-dash-border pt-2"
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <summary className="cursor-pointer text-sm font-medium text-dash-accent">
        More metrics
      </summary>
      {opened && (
        <dl className="mt-3 grid grid-cols-2 gap-3">
          {WEBSITE_DETAIL_COLUMNS.slice(4).map(([key, label]) => (
            <div key={key} className="min-w-0">
              <dt className="text-xs text-dash-ink-secondary">{label}</dt>
              <dd className="break-words text-sm font-semibold tabular-nums">
                {formatWebsiteMetric(key, row[key])}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </details>
  );
}

export const WebsiteDetailTable = memo(function WebsiteDetailTable({
  rows,
  kind,
}: {
  rows: Array<Partial<WebsiteMetrics> & { name?: string; date?: string }>;
  kind: "date" | "page";
}) {
  const columns = WEBSITE_DETAIL_COLUMNS;
  const desktop = useSyncExternalStore(watchLayout, readLayout, serverLayout);
  const { region, visible, reveal } = useNearViewport<HTMLDivElement>();
  const pending = !visible || desktop === null;
  const label = kind === "date" ? "Daily website metrics" : "Landing page metrics";
  return (
    <div
      ref={region}
      role="region"
      aria-label={label}
      tabIndex={0}
      onFocus={reveal}
      aria-busy={pending}
      className={desktop
        ? `mt-3 max-w-full overflow-x-auto ${kind === "date" ? "max-h-[420px] overflow-y-auto" : ""}`
        : "mt-3 max-h-[480px] space-y-2 overflow-y-auto"}
    >
      {pending ? (
        <div className={`min-h-24 text-sm text-dash-ink-secondary ${kind === "date" && rows.length >= 9 ? "h-[480px] sm:h-[420px]" : ""}`}>
          Loading {label.toLowerCase()}…
        </div>
      ) : desktop ? (
        <table className="w-full text-left text-sm" style={{ minWidth: 1100 }}>
          <thead className="sticky top-0 bg-dash-card">
            <tr>
              <th className="pb-3 pr-5">
                {kind === "date" ? "Date" : "Landing page"}
              </th>
              {columns.map(([key, label]) => (
                <th key={key} className="whitespace-nowrap pb-3 pr-4">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.date ?? row.name}
                className="border-t border-dash-border"
              >
                <th
                  className={
                    kind === "date"
                      ? "whitespace-nowrap py-3 pr-5 text-left font-normal"
                      : "max-w-xs break-all py-3 pr-5 text-left font-normal"
                  }
                >
                  {kind === "date" ? detailDate(row.date) : row.name}
                </th>
                {columns.map(([key]) => (
                  <td key={key} className="whitespace-nowrap py-3 pr-4">
                    {formatWebsiteMetric(key, row[key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        rows.map((row) => (
          <article
            key={row.date ?? row.name}
            className="rounded-xl border border-dash-border bg-dash-bg p-3 [content-visibility:auto] [contain-intrinsic-block-size:auto_210px]"
          >
            <h3
              className={
                kind === "date"
                  ? "whitespace-nowrap text-sm font-semibold"
                  : "break-all text-sm font-semibold"
              }
            >
              {kind === "date" ? detailDate(row.date) : row.name}
            </h3>
            <dl className="mt-3 grid grid-cols-2 gap-3">
              {columns.slice(0, 4).map(([key, label]) => (
                <div key={key} className="min-w-0">
                  <dt className="text-xs text-dash-ink-secondary">{label}</dt>
                  <dd className="break-words text-sm font-semibold tabular-nums">
                    {formatWebsiteMetric(key, row[key])}
                  </dd>
                </div>
              ))}
            </dl>
            <MoreMetrics row={row} />
          </article>
        ))
      )}
    </div>
  );
});
