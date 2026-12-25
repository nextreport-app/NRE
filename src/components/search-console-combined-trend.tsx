"use client";
import { useEffect, useRef, useState } from "react";
import {
  formatGscMetric,
  GSC_LABELS,
  type GscMetric,
  type GscSnapshot,
} from "@/lib/search-console/model";
import { searchDate } from "@/lib/search-console/presentation";
export function SearchConsoleCombinedTrend({
  data,
  onMetric,
}: {
  data: GscSnapshot;
  onMetric: (metric: GscMetric) => void;
}) {
  const ref = useRef<HTMLElement>(null),
    [width, setWidth] = useState(800),
    [focused, setFocused] = useState("");
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setWidth(Math.max(240, Math.floor(w)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const start = Date.parse(data.currentPeriod.startIso + "T12:00Z"),
    left = 48,
    right = width - 48,
    top = 36,
    bottom = 218;
  const rows = data.trend
    .map((row) => ({
      ...row,
      iso: row.name.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3"),
    }))
    .map((row) => ({
      ...row,
      day: (Date.parse(row.iso + "T12:00Z") - start) / 86400000,
    }))
    .filter(
      (row) => Number.isInteger(row.day) && row.day >= 0 && row.day < data.days,
    )
    .sort((a, b) => a.day - b.day);
  const max = (key: "clicks" | "impressions") =>
    Math.max(4, ...rows.map((r) => r[key] ?? 0));
  const x = (day: number) =>
      left + (day / Math.max(1, data.days - 1)) * (right - left),
    y = (value: number, key: "clicks" | "impressions") =>
      bottom - (value / max(key)) * (bottom - top);
  const selected = rows.find((r) => r.iso === focused) ?? rows.at(-1);
  const color = { clicks: "var(--nre-search-clicks,#2563eb)", impressions: "var(--nre-search-impressions,#7c3aed)" };
  function inspectAt(clientX: number, element: SVGSVGElement) {
    if (!rows.length) return;
    const box = element.getBoundingClientRect();
    if (!box.width) return;
    const at = (clientX - box.left) / box.width * width;
    setFocused(rows.reduce((best, row) =>
      Math.abs(x(row.day) - at) < Math.abs(x(best.day) - at) ? row : best,
      rows[0]).iso);
  }
  function paths(key: "clicks" | "impressions") {
    const groups: (typeof rows)[] = [];
    for (const row of rows) {
      if (row[key] == null) continue;
      const last = groups.at(-1);
      if (!last || last.at(-1)!.day + 1 !== row.day) groups.push([row]);
      else last.push(row);
    }
    return groups.map((group, i) => (
      <path
        key={`${key}:${i}`}
        data-series={key}
        d={group
          .map((r, i) => `${i ? "L" : "M"}${x(r.day)},${y(r[key]!, key)}`)
          .join(" ")}
        fill="none"
        stroke={color[key]}
        strokeWidth="2.5"
        strokeDasharray={key === "impressions" ? "6 4" : undefined}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    ));
  }
  const ticks =
    width < 450
      ? [0, data.days - 1]
      : [
          0,
          Math.round((data.days - 1) / 3),
          Math.round((2 * (data.days - 1)) / 3),
          data.days - 1,
        ];
  return (
    <section
      ref={ref}
      aria-label="Search performance trend"
      className="nre-search-trend mt-5 min-w-0 rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-dash-ink-secondary">
            Search performance over time
          </p>
          <h2 className="mt-1 text-lg font-semibold">
            Daily clicks and impressions
          </h2>
          <p className="mt-1 text-xs text-dash-ink-secondary">
            {searchDate(data.currentPeriod.startIso)} –{" "}
            {searchDate(data.currentPeriod.endIso)}
          </p>
        </div>
        <label className="text-xs text-dash-ink-secondary">
          Chart metric
          <select
            aria-label="Search chart metric"
            value="combined"
            onChange={(e) => onMetric(e.target.value as GscMetric)}
            className="mt-1 block min-h-11 max-w-full rounded-lg border border-dash-border bg-dash-bg px-3 py-2 text-sm text-dash-ink"
          >
            <option value="combined">Clicks and impressions</option>
            {(["clicks", "impressions", "ctr", "position"] as const).map(
              (key) => (
                <option key={key} value={key}>
                  {GSC_LABELS[key]}
                </option>
              ),
            )}
          </select>
        </label>
      </div>
      <div
        className="mt-4 flex flex-wrap gap-5 rounded-xl border border-dash-border bg-dash-bg px-3 py-2"
        aria-live="polite"
      >
        <span className="text-sm text-dash-ink-secondary">
          {selected ? searchDate(selected.iso) : "No daily rows reported"}
        </span>
        {(["clicks", "impressions"] as const).map((key) => (
          <span key={key} className="inline-flex items-center gap-2 text-sm">
            <span
              aria-hidden="true"
              className="w-5 border-t-[3px]"
              style={{ borderColor: color[key], borderStyle: key === "clicks" ? "solid" : "dashed" }}
            />
            <strong>{formatGscMetric(key, selected?.[key] ?? null)}</strong>{" "}
            {key}
          </span>
        ))}
      </div>
      {rows.length > 0 && (
        <svg
          className="mt-3 block w-full"
          viewBox={`0 0 ${width} 256`}
          role="group"
          onPointerMove={event => { if (event.pointerType === "mouse") inspectAt(event.clientX, event.currentTarget); }}
          onClick={event => { if (event.detail > 0) inspectAt(event.clientX, event.currentTarget); }}
          aria-label="Daily clicks and impressions. Solid blue clicks use the left scale. Dashed purple impressions use the right scale."
        >
          <text x={left} y="16" fontSize="11" fill={color.clicks}>
            Clicks
          </text>
          <text
            x={right}
            y="16"
            fontSize="11"
            textAnchor="end"
            fill={color.impressions}
          >
            Impressions
          </text>
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <g key={t}>
              <line
                x1={left}
                x2={right}
                y1={bottom - t * (bottom - top)}
                y2={bottom - t * (bottom - top)}
                stroke="var(--nre-dash-border)"
                strokeDasharray={t ? "3 5" : undefined}
              />
              <text
                x={left - 8}
                y={bottom - t * (bottom - top) + 4}
                textAnchor="end"
                fontSize="11"
                fill={color.clicks}
              >
                {new Intl.NumberFormat("en", {
                  notation: "compact",
                  maximumFractionDigits: 1,
                }).format(Math.round(max("clicks") * t))}
              </text>
              <text
                x={right + 8}
                y={bottom - t * (bottom - top) + 4}
                fontSize="11"
                fill={color.impressions}
              >
                {new Intl.NumberFormat("en", {
                  notation: "compact",
                  maximumFractionDigits: 1,
                }).format(Math.round(max("impressions") * t))}
              </text>
            </g>
          ))}
          {paths("clicks")}
          {paths("impressions")}
          {rows.map((row, index) => (
            <g key={row.iso}>
              {(["clicks", "impressions"] as const).map(
                (key) =>
                  row[key] != null && (
                    <circle
                      key={key}
                      cx={x(row.day)}
                      cy={y(row[key]!, key)}
                      r={selected?.iso === row.iso ? 5 : rows.length <= 31 ? 3 : 1.5}
                      fill={color[key]}
                    />
                  ),
              )}
              <circle
                data-gsc-date={row.iso}
                cx={x(row.day)}
                cy={y(row.clicks ?? 0, "clicks")}
                r="10"
                fill="transparent"
                tabIndex={selected?.iso===row.iso?0:-1}
                role="button"
                aria-label={`${searchDate(row.iso)}: ${formatGscMetric("clicks", row.clicks)} clicks, ${formatGscMetric("impressions", row.impressions)} impressions`}
                onPointerEnter={() => setFocused(row.iso)}
                onClick={() => setFocused(row.iso)}
                onFocus={() => setFocused(row.iso)}
                onKeyDown={(e) => {
                  if (
                    ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)
                  ) {
                    e.preventDefault();
                    const i =
                      e.key === "Home"
                        ? 0
                        : e.key === "End"
                          ? rows.length - 1
                          : Math.max(
                              0,
                              Math.min(
                                rows.length - 1,
                                index + (e.key === "ArrowLeft" ? -1 : 1),
                              ),
                            );
                    ref.current
                      ?.querySelector<SVGElement>(
                        `[data-gsc-date="${rows[i].iso}"]`,
                      )
                      ?.focus();
                  }
                }}
              >
                <title>{`${searchDate(row.iso)}: ${formatGscMetric("clicks", row.clicks)} clicks; ${formatGscMetric("impressions", row.impressions)} impressions`}</title>
              </circle>
            </g>
          ))}
          {[...new Set(ticks)].map((day) => (
            <text
              key={day}
              x={x(day)}
              y="246"
              textAnchor={
                day === 0 ? "start" : day === data.days - 1 ? "end" : "middle"
              }
              fontSize="11"
              fill="var(--nre-dash-ink-secondary)"
            >
              {searchDate(
                new Date(start + day * 86400000).toISOString().slice(0, 10),
              )}
            </text>
          ))}
        </svg>
      )}
      {rows.length > 0 && (
        <p className="mt-2 text-sm text-dash-ink-secondary">
          Clicks use the left scale and impressions use the right. Tap a point or use
          the arrow keys to compare both values. Gaps indicate missing days.
        </p>
      )}
    </section>
  );
}
