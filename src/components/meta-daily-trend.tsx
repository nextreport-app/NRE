"use client";
import { useEffect, useId, useRef, useState } from "react";
import type {
  AnalysisMetric,
  AnalysisResponse,
} from "@/lib/performance-monitor/analysis";
import { Change, formatted } from "./meta-comparison-metrics";
const date = (iso: string) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T12:00:00Z`));
export function MetaDailyTrend({
  data,
  metric,
  currency,
  compact = false,
  comparison = true,
  shade = false,
}: {
  data: AnalysisResponse;
  metric: AnalysisMetric;
  currency: string;
  compact?: boolean;
  comparison?: boolean;
  shade?: boolean;
}) {
  const gradientId = `trend-area-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const chart = useRef<HTMLDivElement>(null),
    [width, setWidth] = useState(800);
  useEffect(() => {
    const element = chart.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next) setWidth(Math.max(220, Math.floor(next)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const [selected, setSelected] = useState(0),
    a = data.current ?? [],
    b = comparison ? (data.previous ?? []) : [],
    index = Math.min(selected, Math.max(0, a.length - 1));
  const values = [...a, ...b]
      .map((point) => point.values[metric.key])
      .filter((value): value is number => value != null),
    peak = Math.max(0, ...values) || 1,
    magnitude = 10 ** Math.floor(Math.log10(peak)),
    max = (Math.ceil((peak / magnitude) * 2) / 2) * magnitude;
  const bottom = compact ? 165 : 205,
    plotHeight = compact ? 135 : 175;
  const x = (i: number) => 52 + (i / Math.max(1, a.length - 1)) * (width - 76),
    y = (value: number) => bottom - (value / max) * plotHeight;
  function path(points: typeof a) {
    let connected = false;
    return points
      .map((point, i) => {
        const value = point.values[metric.key];
        if (value == null) {
          connected = false;
          return "";
        }
        const command = connected ? "L" : "M";
        connected = true;
        return `${command}${x(i)},${y(value)}`;
      })
      .join(" ");
  }
  function areaPath() {
    const segments: string[] = [];
    let points: { x: number; y: number }[] = [];
    const flush = () => {
      if (points.length) {
        segments.push(
          `M${points[0].x},${bottom} ` +
            points.map((point) => `L${point.x},${point.y}`).join(" ") +
            ` L${points.at(-1)!.x},${bottom} Z`,
        );
        points = [];
      }
    };
    a.forEach((point, i) => {
      const value = point.values[metric.key];
      if (value == null) flush();
      else points.push({ x: x(i), y: y(value) });
    });
    flush();
    return segments.join(" ");
  }
  const current = a[index],
    previous = b[index],
    ticks = [0, Math.floor((a.length - 1) / 2), a.length - 1];
  return (
    <div className={compact ? "nre-meta-daily-compact" : undefined}>
      {comparison && <div className="mt-3 flex flex-wrap gap-4 text-sm">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-1 w-7 rounded bg-blue-500" />
          Selected period
        </span>
        {comparison && (
          <span className="inline-flex items-center gap-2">
            <span
              aria-hidden="true"
              className="w-7 border-t-2 border-dashed border-slate-400"
            />
            Previous period
          </span>
        )}
      </div>}
      <div ref={chart}>
        {!values.length ? (
          <p className="mt-4 rounded-lg border border-dash-border p-4 text-sm">
            Meta did not return confirmed {metric.label.toLowerCase()} for this
            selection. Choose another metric or refresh this section.
          </p>
        ) : (
          <svg
            role="img"
            aria-label={`Daily ${metric.label} ${comparison ? "comparison" : "trend"}. Use left and right arrow keys to explore days.`}
            tabIndex={0}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                event.preventDefault();
                setSelected((value) =>
                  Math.min(
                    a.length - 1,
                    Math.max(0, value + (event.key === "ArrowRight" ? 1 : -1)),
                  ),
                );
              }
            }}
            className="mt-3 w-full rounded-lg focus-visible:outline-2 focus-visible:outline-dash-accent"
            viewBox={`0 0 ${width} ${compact ? 205 : 245}`}
          >
            {[0, 0.5, 1].map((fraction) => (
              <g key={fraction}>
                <line
                  x1="52"
                  x2={width - 24}
                  y1={y(max * fraction)}
                  y2={y(max * fraction)}
                  stroke="currentColor"
                  opacity=".12"
                />
                <text
                  x="45"
                  y={y(max * fraction) + 4}
                  textAnchor="end"
                  fill="currentColor"
                  opacity=".7"
                  fontSize="12"
                >
                  {new Intl.NumberFormat("en-US", {
                    notation: "compact",
                    maximumFractionDigits:
                      max < 1 ? 4 : metric.unit === "percent" ? 2 : 1,
                    ...(metric.unit === "money"
                      ? { style: "currency", currency }
                      : {}),
                  }).format(max * fraction) +
                    (metric.unit === "percent"
                      ? "%"
                      : metric.unit === "multiple"
                        ? "×"
                        : "")}
                </text>
              </g>
            ))}
            {shade && (
              <>
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3b82f6" stopOpacity=".28" />
                    <stop
                      offset="100%"
                      stopColor="#3b82f6"
                      stopOpacity=".025"
                    />
                  </linearGradient>
                </defs>
                <path
                  data-trend-area="true"
                  d={areaPath()}
                  fill={`url(#${gradientId})`}
                  stroke="none"
                />
              </>
            )}
            {comparison && (
              <path
                d={path(b)}
                fill="none"
                stroke="#94a3b8"
                strokeWidth="2.5"
                strokeDasharray="6 5"
              />
            )}
            <path d={path(a)} fill="none" stroke="#3b82f6" strokeWidth="3" />
            <line
              x1={x(index)}
              x2={x(index)}
              y1="25"
              y2={bottom}
              stroke="currentColor"
              opacity=".15"
            />
            {a.map((point, i) => {
              const value = point.values[metric.key];
              return (
                <g key={point.date}>
                  <rect
                    x={x(i) - (width - 76) / 2 / Math.max(1, a.length - 1)}
                    y="22"
                    width={(width - 76) / Math.max(1, a.length - 1)}
                    height={compact ? 145 : 185}
                    fill="transparent"
                    onMouseEnter={() => setSelected(i)}
                    onClick={() => setSelected(i)}
                  />
                  {value != null && (
                    <circle
                      cx={x(i)}
                      cy={y(value)}
                      r={i === index ? 5 : 2.5}
                      fill="#3b82f6"
                      stroke="var(--nre-dash-card, #fff)"
                      strokeWidth="1.5"
                      pointerEvents="none"
                    />
                  )}
                </g>
              );
            })}
            {[...new Set(ticks)]
              .filter((i) => a[i])
              .map((i) => (
                <text
                  key={i}
                  x={x(i)}
                  y={compact ? 190 : 230}
                  textAnchor="middle"
                  fontSize="12"
                  fill="currentColor"
                >
                  {date(a[i].date)}
                </text>
              ))}
          </svg>
        )}
      </div>
      {current && (
        <div className="nre-meta-day-detail mt-3 rounded-xl border border-dash-border bg-dash-bg p-3 sm:p-4">
          <div className="nre-meta-day-header flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-semibold">
              {comparison
                ? `Day ${index + 1} of each period`
                : date(current.date)}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                className="min-h-10 cursor-pointer rounded-lg border border-dash-border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-40"
                disabled={index === 0}
                onClick={() => setSelected(index - 1)}
              >
                Previous day
              </button>
              <button
                type="button"
                className="min-h-10 cursor-pointer rounded-lg border border-dash-border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-40"
                disabled={index + 1 >= a.length}
                onClick={() => setSelected(index + 1)}
              >
                Next day
              </button>
            </div>
          </div>
          <div
            aria-live="polite"
            className={`nre-meta-day-values mt-3 grid ${comparison ? "grid-cols-2" : "grid-cols-1"} gap-3`}
          >
            <p>
              <span className="block text-sm text-dash-ink-secondary">
                {comparison ? date(current.date) : metric.label}
              </span>
              <strong className="mt-1 block break-words text-lg tabular-nums">
                {formatted(current.values[metric.key], metric.unit, currency)}
              </strong>
            </p>
            {comparison && (
              <p>
                <span className="block text-sm text-dash-ink-secondary">
                  {previous ? date(previous.date) : "Previous period"}
                </span>
                <strong className="mt-1 block break-words text-lg tabular-nums">
                  {formatted(
                    previous?.values[metric.key],
                    metric.unit,
                    currency,
                  )}
                </strong>
              </p>
            )}
          </div>
          {comparison && (
            <div className="mt-2">
              <Change
                metric={{
                  key: metric.key,
                  label: metric.label,
                  current: current.values[metric.key],
                  previous: previous?.values[metric.key],
                  unit: metric.unit,
                }}
                fresh={true}
              />
            </div>
          )}
        </div>
      )}
      <p className="mt-3 text-xs text-dash-ink-secondary">
        {comparison ? "Aligned by day within each period. " : ""}Gaps mean no
        confirmed data; missing counts are not treated as zero.
      </p>
    </div>
  );
}
