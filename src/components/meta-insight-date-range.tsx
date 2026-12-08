"use client";
import { PerformanceUpdateControl } from "./performance-update-control";
import { useState } from "react";
import { WizardDatePicker } from "./report-upload-wizard/ui/wizard-date-picker";
import {
  insightPeriods,
  insightPreset,
  type InsightDateRange,
} from "@/lib/performance-monitor/insight-periods";
const button =
  "nre-meta-date-preset min-h-11 cursor-pointer rounded-lg border border-dash-border px-3 py-2 text-sm font-medium disabled:opacity-50";
export function MetaInsightDateRange({
  timezone,
  value,
  onChange,
  defaultPeriod,
  disabled = false,
  busy = false,
  checkedAt,
}: {
  timezone: string;
  value: InsightDateRange | null;
  onChange: (value: InsightDateRange | null) => void;
  defaultPeriod?: { startIso: string; endIso: string };
  disabled?: boolean;
  busy?: boolean;
  checkedAt?: string;
}) {
  const [calendarRequest, setCalendarRequest] = useState(0);
  const initial =
    value ??
    (defaultPeriod
      ? { start: defaultPeriod.startIso, end: defaultPeriod.endIso }
      : insightPreset(timezone, 7));
  const [mode, setMode] = useState(() => {
      if (!value) return "dashboard";
      for (const days of [30, 7] as const) {
        const range = insightPreset(timezone, days);
        if (value.start === range.start && value.end === range.end)
          return String(days);
      }
      return "custom";
    }),
    [start, setStart] = useState(initial.start),
    [end, setEnd] = useState(initial.end),
    [error, setError] = useState("");
  function preset(days: 7 | 30) {
    const next = insightPreset(timezone, days);
    setMode(String(days));
    setError("");
    setStart(next.start);
    setEnd(next.end);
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
            setCalendarRequest((n) => n + 1);
            setError("");
          }}
        >
          Custom dates
        </button>
        {value && mode !== "30" && (
          <button
            type="button"
            className="min-h-11 cursor-pointer px-2 text-sm font-medium text-dash-accent"
            disabled={disabled}
            onClick={() => {
              setMode("dashboard");
              setError("");
            }}
          >
            Use dashboard dates
          </button>
        )}
      </div>
      <form
        className="mt-3 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          try {
            if (mode !== "dashboard") insightPeriods(timezone, { start, end });
            setError("");
            onChange(mode === "dashboard" ? null : { start, end });
          } catch (error) {
            setError(
              error instanceof Error ? error.message : "Choose valid dates.",
            );
          }
        }}
      >
        {mode === "custom" && (
          <>
            {" "}
            <div className="w-full sm:w-48">
              <WizardDatePicker
                openRequest={calendarRequest}
                label="From"
                value={start}
                maxIso={insightPreset(timezone, 7).end}
                onChange={setStart}
                disabled={disabled}
                showYear
              />
            </div>
            <div className="w-full sm:w-48">
              <WizardDatePicker
                label="To"
                value={end}
                minIso={start}
                maxIso={insightPreset(timezone, 7).end}
                onChange={setEnd}
                disabled={disabled}
                showYear
              />
            </div>
          </>
        )}
        <PerformanceUpdateControl
          type="submit"
          busy={busy}
          disabled={disabled}
          dirty={
            mode === "dashboard"
              ? value !== null
              : value?.start !== start || value?.end !== end
          }
          valid={!!checkedAt}
          checkedAt={checkedAt}
        />
      </form>
      {error && (
        <p role="alert" className="mt-2 text-sm text-dash-error">
          {error}
        </p>
      )}
    </div>
  );
}
