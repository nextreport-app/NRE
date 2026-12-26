"use client";
import { useState } from "react";
import { searchMovement } from "@/lib/search-console/movement";
import { formatGscMetric, type GscSnapshot } from "@/lib/search-console/model";

export function SearchMovement({ data }: { data: GscSnapshot }) {
  const [dimension, setDimension] = useState("page");
  const [group, setGroup] = useState("all");
  const [term, setTerm] = useState("");
  const [exclude, setExclude] = useState(false);
  const page = dimension === "page";
  const previous = page ? data.previousPages : data.previousQueries;
  const needle = term.trim().toLowerCase();
  const rows = searchMovement(
    page ? data.pages : data.queries,
    previous ?? [],
  ).filter(
    (row) =>
      (group === "all" || row.group === group) &&
      (!needle || row.name.toLowerCase().includes(needle) !== exclude),
  );
  const field =
    "min-h-11 min-w-0 rounded-xl border border-dash-border bg-dash-bg px-3 text-base";
  return (
    <section className="mt-5 min-w-0 rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5">
      <h2 className="text-lg font-semibold">Where did search clicks change?</h2>
      <p className="mt-1 text-sm text-dash-ink-secondary">
        Previous period → selected period. Only rows in both top 20 lists have a
        measurable change. Missing rows can fall outside the list or be hidden
        by Google.
      </p>
      <div className="my-4 flex flex-wrap items-center gap-2">
        <select
          className={field}
          aria-label="Compare search results by"
          value={dimension}
          onChange={(e) => {
            setDimension(e.target.value);
            setTerm("");
            setGroup("all");
            setExclude(false);
          }}
        >
          <option value="page">Pages</option>
          <option value="query">Queries</option>
        </select>
        <select
          className={field}
          aria-label="Change in clicks"
          value={group}
          onChange={(e) => setGroup(e.target.value)}
        >
          <option value="all">All changes</option>
          <option value="gained">Gained clicks</option>
          <option value="lost">Lost clicks</option>
          <option value="flat">Unchanged</option>
          <option value="unmatched">One period only</option>
        </select>
        <input
          className={field + " flex-1"}
          aria-label="Filter names"
          type="search"
          placeholder={page ? "Page contains…" : "Query or brand name…"}
          maxLength={100}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
        <label className="inline-flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={exclude}
            onChange={(e) => setExclude(e.target.checked)}
          />
          Exclude matches
        </label>
      </div>
      {!previous ? (
        <p>Refresh this dashboard to load the earlier top results.</p>
      ) : !rows.length ? (
        <p role="status">No results match these filters.</p>
      ) : (
        <ul
          className="max-h-[28rem] divide-y divide-dash-border overflow-auto"
          tabIndex={0}
          aria-label="Changes by search result"
        >
          {rows.map((row) => (
            <li key={row.name} className="py-3">
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <strong className="min-w-0 break-all">{row.name}</strong>
                <span className="font-semibold">
                  {row.change === null
                    ? "One period only"
                    : row.change === 0
                      ? "No change"
                      : (row.change > 0 ? "+" : "") + row.change + " clicks"}
                </span>
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                {(["clicks", "impressions", "ctr", "position"] as const).map(
                  (key) => (
                    <div key={key}>
                      <dt className="text-xs text-dash-ink-secondary">
                        {
                          {
                            clicks: "Clicks",
                            impressions: "Impressions",
                            ctr: "CTR",
                            position: "Avg. position",
                          }[key]
                        }
                      </dt>
                      <dd className="tabular-nums">
                        {row.previous
                          ? formatGscMetric(key, row.previous[key])
                          : "—"}{" "}
                        →{" "}
                        {row.current
                          ? formatGscMetric(key, row.current[key])
                          : "—"}
                      </dd>
                    </div>
                  ),
                )}
              </dl>
              {row.lowVolume && (
                <p className="mt-2 text-xs text-dash-ink-secondary">
                  Fewer than 20 impressions in at least one period. Small
                  changes can look large.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
