"use client";
import { useState } from "react";
import {
  insightPeriods,
  insightPreset,
  type InsightDateRange,
} from "@/lib/performance-monitor/insight-periods";
const button =
  "min-h-11 cursor-pointer rounded-lg border border-dash-border px-3 py-2 text-sm font-medium disabled:opacity-50";
export function MetaInsightDateRange({
  timezone,
  value,
  onChange,
  defaultPeriod,
  disabled = false,
}: {
  timezone: string;
  value: InsightDateRange | null;
  onChange: (value: InsightDateRange | null) => void;
  defaultPeriod?: { startIso: string; endIso: string };
  disabled?: boolean;
}) {
  const initial =
    value ??
    (defaultPeriod
      ? { start: defaultPeriod.startIso, end: defaultPeriod.endIso }
      : insightPreset(timezone, 30));
  const [mode, setMode] = useState("dashboard"),
    [start, setStart] = useState(initial.start),
    [end, setEnd] = useState(initial.end),
    [error, setError] = useState("");
  function preset(days: 7 | 30) {
    const next = insightPreset(timezone, days);
    setMode(String(days));
    setError("");
    setStart(next.start);
    setEnd(next.end);
    onChange(next);
  }
  return (
    <div className="my-3">
      <div
        role="group"
        aria-label="Section date range"
        className="flex flex-wrap gap-2"
      >
        {([7, 30] as const).map((days) => (
          <button
            type="button"
            className={`${button} ${mode === String(days) ? "bg-dash-accent text-white" : "bg-dash-card"}`}
            aria-pressed={mode === String(days)}
            disabled={disabled}
            key={days}
            onClick={() => preset(days)}
          >
            Last {days} days
          </button>
        ))}
        <button
          type="button"
          className={`${button} ${mode === "custom" ? "bg-dash-accent text-white" : "bg-dash-card"}`}
          aria-pressed={mode === "custom"}
          disabled={disabled}
          onClick={() => {
            setMode("custom");
            setError("");
          }}
        >
          Custom dates
        </button>
        {value && (
          <button
            type="button"
            className="min-h-11 cursor-pointer px-2 text-sm font-medium text-dash-accent"
            disabled={disabled}
            onClick={() => {
              setMode("dashboard");
              setError("");
              onChange(null);
            }}
          >
            Use dashboard dates
          </button>
        )}
      </div>
      {mode === "custom" && (
        <form
          className="mt-3 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            try {
              insightPeriods(timezone, { start, end });
              setError("");
              onChange({ start, end });
            } catch (error) {
              setError(
                error instanceof Error ? error.message : "Choose valid dates.",
              );
            }
          }}
        >
          <label className="min-w-0 text-sm">
            From
            <input
              type="date"
              className="mt-1 block w-full rounded-lg border border-dash-border bg-dash-card px-3 py-2"
              value={start}
              max={insightPreset(timezone, 7).end}
              disabled={disabled}
              onChange={(event) => setStart(event.target.value)}
              required
            />
          </label>
          <label className="min-w-0 text-sm">
            To
            <input
              type="date"
              className="mt-1 block w-full rounded-lg border border-dash-border bg-dash-card px-3 py-2"
              value={end}
              max={insightPreset(timezone, 7).end}
              disabled={disabled}
              onChange={(event) => setEnd(event.target.value)}
              required
            />
          </label>
          <button
            type="submit"
            className={`${button} bg-dash-card`}
            disabled={disabled}
          >
            Apply dates
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-dash-error">
          {error}
        </p>
      )}
    </div>
  );
}
