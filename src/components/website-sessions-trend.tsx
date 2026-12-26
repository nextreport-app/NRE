"use client";
import { memo, useEffect, useId, useState } from "react";
import { useNearViewport } from "@/hooks/use-near-viewport";
import { formatWebsiteMetric } from "./website-detail-table";
import type {
  WebsiteMetric,
  WebsiteSnapshot,
} from "@/lib/website-dashboard/model";
import { searchDate } from "@/lib/search-console/presentation";

const compactNumber = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export const WebsiteSessionsTrend = memo(function WebsiteSessionsTrend({ data }: { data: WebsiteSnapshot }) {
  const { region: container, visible, reveal } = useNearViewport<HTMLElement>();
  const [width, setWidth] = useState(800);
  useEffect(() => {
    const element = container.current;
    if (!visible || !element) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next) setWidth(Math.max(200, Math.floor(next)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [container, visible]);
  const [metric, setMetric] = useState<WebsiteMetric>("sessions");
  const [focusedDate, setFocusedDate] = useState("");
  const gradient = useId().replace(/:/g, "");
  const choices: Array<[WebsiteMetric, string]> = [
    ["sessions", "Sessions"],
    ["activeUsers", "Active users"],
    ["totalUsers", "Total users"],
    ["newUsers", "New users"],
    ["screenPageViews", "Page views"],
    ["engagedSessions", "Engaged sessions"],
    ["engagementRate", "Engagement rate"],
    ["bounceRate", "Bounce rate"],
    ["eventCount", "Event count"],
    ["keyEvents", "Key events"],
    ["sessionKeyEventRate", "Key event rate"],
    ["averageSessionDuration", "Avg. session duration"],
  ];
  const label = choices.find(([key]) => key === metric)![1];
  const start = Date.parse(data.currentPeriod.startIso + "T12:00:00Z");
  const points = data.trend
    .filter((row) => row[metric] != null)
    .map((row) => {
      const iso = row.date.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
      return {
        iso,
        day: (Date.parse(iso + "T12:00:00Z") - start) / 86400000,
        value: row[metric]!,
      };
    })
    .filter(({ day }) => Number.isInteger(day) && day >= 0 && day < data.days)
    .sort((a, b) => a.day - b.day);
  const max = Math.max(
    metric.endsWith("Rate") ? 0.01 : 1,
    ...points.map((p) => p.value),
  );
  const yTicks = [
    ...new Set(
      [0, 0.25, 0.5, 0.75, 1].map((fraction) =>
        !metric.endsWith("Rate") && metric !== "averageSessionDuration"
          ? Math.round(max * fraction)
          : max * fraction,
      ),
    ),
  ];
  const left = width < 420 ? 56 : 64,
    right = width - 16;
  const x = (day: number) =>
    left + (day / Math.max(1, data.days - 1)) * (right - left);
  const y = (value: number) => 214 - (value / max) * 168;
  const dateLabel = searchDate;
  const focused =
    points.find((p) => p.iso === focusedDate) ?? points[points.length - 1];
  const segments: (typeof points)[] = [];
  points.forEach((p) => {
    const last = segments[segments.length - 1];
    if (!last || p.day !== last[last.length - 1].day + 1) segments.push([p]);
    else last.push(p);
  });
  function inspectAt(clientX: number, focus = false) {
    const svg = container.current?.querySelector("svg"),
      box = svg?.getBoundingClientRect();
    if (!svg || !box || !points.length) return;
    const target = ((clientX - box.left) / box.width) * width;
    const closest = points.reduce(
      (best, point) =>
        Math.abs(x(point.day) - target) < Math.abs(x(best.day) - target)
          ? point
          : best,
      points[0],
    );
    setFocusedDate(closest.iso);
    if (focus)
      container.current
        ?.querySelector<SVGElement>(`[data-website-date="${closest.iso}"]`)
        ?.focus();
  }
  const ticks = Array.from(
    new Set([
      0,
      ...(width < 500 ? [] : [Math.round((data.days - 1) / 4)]),
      Math.round((data.days - 1) / 2),
      ...(width < 500 ? [] : [Math.round((3 * (data.days - 1)) / 4)]),
      data.days - 1,
    ]),
  );
  return (
    <section
      ref={container}
      onFocus={reveal}
      aria-label="Daily traffic chart"
      className="nre-search-trend mt-5 min-w-0 overflow-hidden rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-dash-ink-secondary">
            Traffic over time
          </p>
          <h2 className="mt-1 text-lg font-semibold">
            Daily {label.toLowerCase()}
          </h2>
          {metric === "bounceRate" && (
            <p className="mt-1 text-xs text-dash-ink-secondary">
              Lower bounce rate means a larger share of engaged sessions.
            </p>
          )}
        </div>
        <label className="min-w-0 max-w-full text-xs text-dash-ink-secondary">
          Chart metric
          <select
            aria-label="Trend metric"
            value={metric}
            onChange={(e) => {
              setMetric(e.target.value as WebsiteMetric);
              setFocusedDate("");
            }}
            className="mt-1 block min-h-11 max-w-full rounded-lg border border-dash-border bg-dash-bg px-3 py-2 text-sm text-dash-ink"
          >
            {choices.map(([key, title]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
          </select>
        </label>
      </div>
      {points.length ? (
        <>
          <div
            aria-live="polite"
            className="mt-4 flex flex-wrap items-baseline gap-2 rounded-xl border border-dash-border bg-dash-bg px-4 py-3"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: "var(--nre-search-focus)" }}
              aria-hidden="true"
            />
            <span className="text-sm text-dash-ink-secondary">
              {focused && dateLabel(focused.iso)}
            </span>
            <strong
              className="text-xl text-emerald-400"
              style={{ color: "var(--nre-search-focus)" }}
            >
              {formatWebsiteMetric(metric, focused?.value)}
            </strong>
            <span className="text-xs text-dash-ink-secondary">
              {label.toLowerCase()}
            </span>
          </div>
          <div className="mt-3 max-w-full">
            <svg
              className="nre-ga4-trend-chart block w-full text-dash-accent"
              viewBox={`0 0 ${width} 254`}
              role="group"
              onPointerMove={(event) => {
                if (event.pointerType === "mouse") inspectAt(event.clientX);
              }}
              onClick={(event) => inspectAt(event.clientX, true)}
              aria-label={`Daily ${label.toLowerCase()} with dates and values. Focus a point for details.`}
            >
              <defs>
                <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor="currentColor"
                    stopOpacity=".18"
                  />
                  <stop
                    offset="100%"
                    stopColor="currentColor"
                    stopOpacity="0"
                  />
                </linearGradient>
              </defs>
              {yTicks.map((value) => (
                <g key={value}>
                  <line
                    x1={left}
                    x2={right}
                    y1={y(value)}
                    y2={y(value)}
                    stroke="var(--nre-dash-border)"
                    strokeDasharray={value ? "3 5" : undefined}
                  />
                  <text
                    x={left - 10}
                    y={y(value) + 4}
                    textAnchor="end"
                    fill="var(--nre-dash-ink-secondary)"
                    fontSize="11"
                  >
                    {!metric.endsWith("Rate") &&
                    metric !== "averageSessionDuration"
                      ? compactNumber.format(value)
                      : formatWebsiteMetric(metric, value)}
                  </text>
                </g>
              ))}
              {ticks.map((day) => (
                <text
                  key={day}
                  x={x(day)}
                  y="242"
                  textAnchor={
                    day === 0
                      ? "start"
                      : day === data.days - 1
                        ? "end"
                        : "middle"
                  }
                  fill="var(--nre-dash-ink-secondary)"
                  fontSize="11"
                >
                  {dateLabel(
                    new Date(start + day * 86400000).toISOString().slice(0, 10),
                  )}
                </text>
              ))}
              {segments.map((segment, index) => {
                const path = segment
                  .map((p, i) => `${i ? "L" : "M"}${x(p.day)},${y(p.value)}`)
                  .join(" ");
                return (
                  <g key={index}>
                    <path
                      d={`${path} L${x(segment[segment.length - 1].day)},214 L${x(segment[0].day)},214 Z`}
                      fill={`url(#${gradient})`}
                    />
                    <path
                      d={path}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              })}
              {points.map((p) => (
                <g key={p.iso}>
                  <circle
                    cx={x(p.day)}
                    cy={y(p.value)}
                    r={focused?.iso === p.iso ? 5 : 3}
                    fill="var(--nre-dash-card)"
                    stroke={
                      focused?.iso === p.iso
                        ? "var(--nre-search-focus)"
                        : "currentColor"
                    }
                    strokeWidth="2"
                  />
                  <circle
                    role="button"
                    data-website-date={p.iso}
                    tabIndex={focused?.iso === p.iso ? 0 : -1}
                    aria-label={`${dateLabel(p.iso)}: ${formatWebsiteMetric(metric, p.value)} ${label.toLowerCase()}`}
                    cx={x(p.day)}
                    cy={y(p.value)}
                    r="11"
                    fill="transparent"
                    className="cursor-pointer focus:outline-dash-accent"
                    onFocus={() => setFocusedDate(p.iso)}
                    onClick={(event) => {
                      if (event.detail === 0) {
                        event.stopPropagation();
                        setFocusedDate(p.iso);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (
                        ["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                          e.key,
                        )
                      ) {
                        e.preventDefault();
                        const index = points.findIndex(
                          (point) => point.iso === p.iso,
                        );
                        const next =
                          e.key === "Home"
                            ? 0
                            : e.key === "End"
                              ? points.length - 1
                              : Math.max(
                                  0,
                                  Math.min(
                                    points.length - 1,
                                    index + (e.key === "ArrowLeft" ? -1 : 1),
                                  ),
                                );
                        container.current
                          ?.querySelector<SVGElement>(
                            `[data-website-date="${points[next].iso}"]`,
                          )
                          ?.focus();
                      }
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setFocusedDate(p.iso);
                      }
                    }}
                  >
                    <title>{`${dateLabel(p.iso)}: ${formatWebsiteMetric(metric, p.value)}`}</title>
                  </circle>
                </g>
              ))}
            </svg>
          </div>
          <p className="mt-2 text-xs text-dash-ink-secondary">
            Hover, tap or focus a point for its daily value. Missing days appear
            as gaps.
          </p>
        </>
      ) : (
        <p className="mt-4 text-sm text-dash-ink-secondary">
          Daily {label.toLowerCase()} are unavailable for these dates. Refresh
          to load the latest metrics.
        </p>
      )}
    </section>
  );
});
