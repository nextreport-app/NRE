"use client";
import { useEffect, useId, useRef, useState } from "react";
import type {
  AnalysisMetric,
  AnalysisResponse,
} from "@/lib/performance-monitor/analysis";
import {
  confirmed,
  defaultTrendCompanion,
  trailingAverage,
  trendMaximum,
  trendSegments,
  trendStats,
} from "@/lib/performance-monitor/trend-chart";
import { formatted } from "./meta-comparison-metrics";
const date = (iso: string) =>
  new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T12:00Z`));
export function MetaDailyExplorer({
  data,
  metric,
  currency,
  metrics = data.metrics,
}: {
  data: AnalysisResponse;
  metric: AnalysisMetric;
  currency: string;
  metrics?: AnalysisMetric[];
}) {
  const ref = useRef<HTMLDivElement>(null),
    [width, setWidth] = useState(800),
    [companionKey, setCompanionKey] = useState<string | null>(null),
    [average, setAverage] = useState(false),
    [selected, setSelected] = useState(0),
    uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setWidth(Math.max(260, Math.floor(w)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const points = data.current ?? [],
    options = metrics.filter(
      (m) =>
        m.key !== metric.key && points.some((p) => confirmed(p.values[m.key])),
    );
  const companion =
    companionKey === ""
      ? undefined
      : (options.find((m) => m.key === companionKey) ??
        defaultTrendCompanion(metric, metrics, points));
  const values = points.map((p) =>
      confirmed(p.values[metric.key]) ? p.values[metric.key] : null,
    ),
    secondary = points.map((p) =>
      companion && confirmed(p.values[companion.key])
        ? p.values[companion.key]
        : null,
    ),
    moving = trailingAverage(points, metric.key),
    stats = trendStats(points, metric),
    showAverage = average && points.length >= 7;
  const max = trendMaximum(values),
    rightMax = trendMaximum(secondary),
    bottom = 245,
    top = 40,
    height = 205,
    left = 64,
    right = companion ? 76 : 24,
    plot = width - left - right,
    x = (i: number) => left + (i / Math.max(1, points.length - 1)) * plot,
    y = (v: number) => bottom - (v / max) * height,
    ry = (v: number) => bottom - (v / rightMax) * height;
  const dates = points.map((p) => p.date),
    groups = trendSegments(values, dates, x, y),
    secondaryGroups = trendSegments(secondary, dates, x, ry),
    averageGroups = trendSegments(moving, dates, x, y),
    index = Math.min(selected, Math.max(0, points.length - 1)),
    current = points[index];
  const axis = (v: number, m: AnalysisMetric) =>
    new Intl.NumberFormat("en", {
      notation: "compact",
      maximumFractionDigits: v < 1 ? 4 : 1,
      ...(m.unit === "money" ? { style: "currency", currency } : {}),
    }).format(v) +
    (m.unit === "percent" ? "%" : m.unit === "multiple" ? "×" : "");
  const line = (g: { x: number; y: number }[]) =>
    g.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ");
  function pick(clientX: number) {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setSelected(
      Math.max(
        0,
        Math.min(
          points.length - 1,
          Math.round(
            ((((clientX - rect.left) * width) / rect.width - left) / plot) *
              (points.length - 1),
          ),
        ),
      ),
    );
  }
  const summaryId = `daily-chart-help-${uid}`;
  return (
    <section
      className="nre-meta-trend-explorer"
      aria-label="Daily performance chart"
    >
      <div className="nre-meta-trend-controls">
        <label>
          Compare with
          <select
            aria-label="Compare daily metric with"
            value={companion?.key ?? ""}
            onChange={(e) => setCompanionKey(e.target.value)}
          >
            <option value="">No second metric</option>
            {options.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <label className="nre-meta-trend-average">
          <input
            type="checkbox"
            checked={showAverage}
            disabled={points.length < 7}
            onChange={(e) => setAverage(e.target.checked)}
          />
          3-day trailing average
        </label>
      </div>
      {stats && (
        <div className="nre-meta-trend-stats">
          <div>
            <span>Reported daily average</span>
            <strong>{formatted(stats.average, metric.unit, currency)}</strong>
            <small>
              {stats.known}/{points.length} confirmed days · unweighted
            </small>
          </div>
          <button type="button" onClick={() => setSelected(stats.high.index)}>
            <span>Highest daily {metric.label.toLowerCase()}</span>
            <strong>
              {formatted(stats.high.value, metric.unit, currency)}
            </strong>
            <small>
              {date(points[stats.high.index].date)} · inspect day
              {values.filter((v) => v === stats.high.value).length > 1
                ? " (tied)"
                : ""}
            </small>
          </button>
          <button type="button" onClick={() => setSelected(stats.low.index)}>
            <span>Lowest reported daily value</span>
            <strong>{formatted(stats.low.value, metric.unit, currency)}</strong>
            <small>
              {date(points[stats.low.index].date)} · inspect day
              {values.filter((v) => v === stats.low.value).length > 1
                ? " (tied)"
                : ""}
            </small>
          </button>
        </div>
      )}
      <div className="nre-meta-trend-legend">
        <span>
          <i style={{ background: "#3b82f6" }} />
          {metric.label} · left scale
        </span>
        {companion && (
          <span>
            <i style={{ background: "#a855f7" }} />
            {companion.label} · right scale
          </span>
        )}
        {showAverage && (
          <span>
            <i className="is-dashed" />
            3-day average · left scale
          </span>
        )}
      </div>
      <p id={summaryId} className="nre-meta-trend-help">
        Daily values for {date(data.periodA.startIso)} –{" "}
        {date(data.periodA.endIso)}.{" "}
        {companion
          ? "Each metric uses its own labeled scale; line heights are not directly comparable. "
          : ""}
        Hover, tap or use arrow keys to inspect a day.
      </p>
      <div ref={ref} className="nre-meta-trend-plot">
        {!stats ? (
          <p className="py-6 text-sm">
            No confirmed {metric.label.toLowerCase()} were returned for these
            dates. Choose another metric or update this section.
          </p>
        ) : (
          <svg
            viewBox={`0 0 ${width} 285`}
            role="img"
            tabIndex={0}
            aria-label={`Daily ${metric.label}${companion ? ` and ${companion.label}` : ""}. Arrow keys select days; Home and End select the first and last day.`}
            aria-describedby={summaryId}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse") pick(e.clientX);
            }}
            onPointerDown={(e) => pick(e.clientX)}
            onKeyDown={(e) => {
              if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
                e.preventDefault();
                setSelected((v) =>
                  e.key === "Home"
                    ? 0
                    : e.key === "End"
                      ? points.length - 1
                      : Math.max(
                          0,
                          Math.min(
                            points.length - 1,
                            v + (e.key === "ArrowRight" ? 1 : -1),
                          ),
                        ),
                );
              }
            }}
          >
            <defs>
              <linearGradient
                id={`daily-fill-${uid}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor="#3b82f6" stopOpacity=".19" />
                <stop offset="100%" stopColor="#3b82f6" stopOpacity=".015" />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map((f) => (
              <g key={f}>
                <line
                  x1={left}
                  x2={width - right}
                  y1={y(max * f)}
                  y2={y(max * f)}
                  stroke="currentColor"
                  opacity=".12"
                />
                <text
                  x={left - 9}
                  y={y(max * f) + 4}
                  textAnchor="end"
                  data-axis="primary"
                  fill="currentColor"
                  fontSize="11"
                >
                  {axis(max * f, metric)}
                </text>
                {companion && (
                  <text
                    x={width - right + 9}
                    data-axis="secondary"
                    y={y(max * f) + 4}
                    fill="currentColor"
                    fontSize="11"
                  >
                    {axis(rightMax * f, companion)}
                  </text>
                )}
              </g>
            ))}
            {groups.map((g, i) => (
              <g key={i}>
                <path
                  data-series="primary-area"
                  d={`M${g[0].x},${bottom} ${g.map((p) => `L${p.x},${p.y}`).join(" ")} L${g.at(-1)!.x},${bottom}Z`}
                  fill={`url(#daily-fill-${uid})`}
                />
                <path
                  data-series="primary"
                  d={line(g)}
                  fill="none"
                  stroke="#3b82f6"
                  strokeWidth="3"
                />
              </g>
            ))}
            {secondaryGroups.map((g, i) => (
              <path
                key={i}
                data-series="secondary"
                d={line(g)}
                fill="none"
                stroke="#a855f7"
                strokeWidth="2.5"
              />
            ))}
            {showAverage &&
              averageGroups.map((g, i) => (
                <path
                  key={i}
                  data-series="average"
                  d={line(g)}
                  fill="none"
                  stroke="#3b82f6"
                  strokeWidth="2"
                  strokeDasharray="6 5"
                />
              ))}
            <line
              x1={x(index)}
              x2={x(index)}
              y1={top}
              y2={bottom}
              stroke="currentColor"
              opacity=".25"
              strokeDasharray="3 3"
            />
            {points.map((p, i) => (
              <g key={p.date}>
                {confirmed(values[i]) && (
                  <circle
                    data-point="primary"
                    cx={x(i)}
                    cy={y(values[i]!)}
                    r={i === index ? 5 : points.length > 60 ? 1.5 : 2.5}
                    fill="#3b82f6"
                    stroke="var(--nre-dash-card,#fff)"
                    strokeWidth="1.5"
                  />
                )}
                {companion && confirmed(secondary[i]) && (
                  <circle
                    data-point="secondary"
                    cx={x(i)}
                    cy={ry(secondary[i]!)}
                    r={i === index ? 5 : points.length > 60 ? 1.5 : 2.5}
                    fill="#a855f7"
                    stroke="var(--nre-dash-card,#fff)"
                    strokeWidth="1.5"
                  />
                )}
              </g>
            ))}
            {[
              ...new Set([
                0,
                Math.floor((points.length - 1) / 2),
                points.length - 1,
              ]),
            ]
              .filter((i) => points[i])
              .map((i) => (
                <text
                  key={i}
                  x={x(i)}
                  y={272}
                  textAnchor="middle"
                  fill="currentColor"
                  fontSize="11"
                >
                  {date(points[i].date)}
                </text>
              ))}
          </svg>
        )}
      </div>
      {current && (
        <div className="nre-meta-trend-day" aria-live="polite">
          <div className="nre-meta-trend-day-header">
            <strong>{date(current.date)}</strong>
            <div>
              <button
                type="button"
                disabled={index === 0}
                onClick={() => setSelected(index - 1)}
              >
                Previous day
              </button>
              <button
                type="button"
                disabled={index === points.length - 1}
                onClick={() => setSelected(index + 1)}
              >
                Next day
              </button>
            </div>
          </div>
          <div className="nre-meta-trend-day-values">
            <p>
              <span>{metric.label}</span>
              <strong>{formatted(values[index], metric.unit, currency)}</strong>
            </p>
            {companion && (
              <p>
                <span>{companion.label}</span>
                <strong>
                  {formatted(secondary[index], companion.unit, currency)}
                </strong>
              </p>
            )}
            {showAverage && (
              <p>
                <span>3-day trailing average</span>
                <strong>
                  {formatted(moving[index], metric.unit, currency)}
                </strong>
              </p>
            )}
          </div>
        </div>
      )}
      <p className="nre-meta-trend-help">
        Gaps mark unavailable values, including undefined rates. Real zeros are
        plotted.{" "}
        {showAverage
          ? "The average starts after three consecutive confirmed days. "
          : ""}
        High/low highlights describe the selected metric, not overall campaign
        quality.
      </p>
      <details className="nre-meta-trend-data">
        <summary>View daily data ({points.length} days)</summary>
        <div>
          <table>
            <caption className="sr-only">Daily chart source values</caption>
            <thead>
              <tr>
                <th>Date</th>
                <th>{metric.label}</th>
                {companion && <th>{companion.label}</th>}
                {showAverage && <th>3-day average</th>}
              </tr>
            </thead>
            <tbody>
              {points.map((p, i) => (
                <tr key={p.date}>
                  <th scope="row">{date(p.date)}</th>
                  <td>{formatted(values[i], metric.unit, currency)}</td>
                  {companion && (
                    <td>{formatted(secondary[i], companion.unit, currency)}</td>
                  )}
                  {showAverage && (
                    <td>{formatted(moving[i], metric.unit, currency)}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
