"use client";
import { PerformanceUpdateControl } from "./performance-update-control";
import { DateRangePicker } from "./date-range-picker";
import {
  insightPreset,
  insightPeriods,
  type InsightDateRange,
} from "@/lib/performance-monitor/insight-periods";
export function MetaInsightDateRange({
  timezone,
  value,
  onChange,
  defaultPeriod,
  disabled = false,
  busy = false,
  checkedAt,
  dirty = false,
}: {
  timezone: string;
  value: InsightDateRange | null;
  onChange: (value: InsightDateRange | null) => void;
  defaultPeriod?: { startIso: string; endIso: string };
  disabled?: boolean;
  busy?: boolean;
  checkedAt?: string;
  dirty?: boolean;
}) {
  const initial =
    value ??
    (defaultPeriod
      ? { start: defaultPeriod.startIso, end: defaultPeriod.endIso }
      : insightPreset(timezone, 7));
  return (
    <div className="my-3 flex flex-wrap items-end gap-3">
      <DateRangePicker
        label="Section date range"
        timezone={timezone}
        value={{ startIso: initial.start, endIso: initial.end }}
        maxIso={insightPreset(timezone, 7).end}
        maxDays={31}
        disabled={disabled || busy}
        validate={(range) => {
          try {
            insightPeriods(timezone, {
              start: range.startIso,
              end: range.endIso,
            });
            return "";
          } catch (e) {
            return e instanceof Error ? e.message : "Choose valid dates.";
          }
        }}
        note="Up to 31 completed days · compared with the preceding equal-length period."
        onApply={(range) =>
          onChange({ start: range.startIso, end: range.endIso })
        }
      />
      <PerformanceUpdateControl
        busy={busy}
        disabled={disabled}
        dirty={dirty}
        valid={!!checkedAt}
        checkedAt={checkedAt}
        onClick={() => onChange(value)}
      />
    </div>
  );
}
