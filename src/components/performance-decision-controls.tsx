"use client";
import { PerformanceUpdateControl } from "./performance-update-control";
import {
  usePerformancePeriodContext,
  publishPerformancePeriod,
} from "@/hooks/use-performance-navigation";
import { useState, type ReactNode } from "react";
import { WizardDatePicker } from "./report-upload-wizard/ui/wizard-date-picker";
import { decisionPeriods } from "@/lib/performance-monitor/settings";
import { reportCalendarYesterday } from "@/lib/nre/report-period-selection";
import type { OverviewRow } from "@/lib/agency-overview";
import type { CampaignPerformance } from "@/lib/performance-monitor/facts";
import type { Verdict } from "@/lib/performance-monitor/decision";
const button =
  "rounded-lg border border-dash-border px-3 py-2 text-sm disabled:opacity-50";
const input =
  "w-full min-w-0 rounded-lg border border-dash-border bg-dash-card p-2 text-sm";
export function VerdictBadge({
  verdict,
  fallback = "No strong signal",
}: {
  verdict: Verdict;
  fallback?: string;
}) {
  const colors = {
    critical: "border-red-400 text-red-400",
    review: "border-amber-400 text-amber-400",
    improving: "border-emerald-400 text-emerald-400",
    neutral: "border-dash-border text-dash-ink-secondary",
  };
  return (
    <span
      className={`inline-block rounded-full border px-2 py-1 text-xs ${colors[verdict]}`}
    >
      {verdict === "critical"
        ? "Critical"
        : verdict === "review"
          ? "Review"
          : verdict === "improving"
            ? "Strong performance"
            : fallback}
    </span>
  );
}
export function DecisionSettingsPanel({
  client: c,
  busy,
  save,
  refreshControl,
  beforeSave,
  unified = false,
  resetControl,
  selectionDisabled = false,
  selectionDirty = false,
}: {
  refreshControl?: ReactNode;
  beforeSave?: () => Promise<boolean>;
  unified?: boolean;
  resetControl?: ReactNode;
  selectionDisabled?: boolean;
  selectionDirty?: boolean;
  client: OverviewRow;
  busy: boolean;
  save: (body: object) => Promise<boolean>;
}) {
  const [calendarRequest, setCalendarRequest] = useState(0);
  const legacyPeriod =
    c.comparison.days === 15
      ? (c.performance?.facts?.periodA ??
        decisionPeriods(c.timezone, { performanceWindowDays: 15 }).periodA)
      : null;
  const [mode, setMode] = useState(
      c.comparison.customStart || legacyPeriod
        ? "custom"
        : String(c.comparison.days),
    ),
    [start, setStart] = useState(
      c.comparison.customStart || legacyPeriod?.startIso || "",
    ),
    [end, setEnd] = useState(
      c.comparison.customEnd || legacyPeriod?.endIso || "",
    ),
    [notice, setNotice] = useState("");
  usePerformancePeriodContext(
    legacyPeriod
      ? {
          days: "custom",
          start: legacyPeriod.startIso,
          end: legacyPeriod.endIso,
        }
      : c.comparison.customStart && c.comparison.customEnd
        ? {
            days: "custom",
            start: c.comparison.customStart,
            end: c.comparison.customEnd,
          }
        : { days: c.comparison.days === 30 ? 30 : 7 },
    (value) => {
      if (
        value.days !== "custom" &&
        !c.comparison.customStart &&
        String(value.days) === String(c.comparison.days)
      )
        return;
      if (
        value.days === "custom" &&
        value.start === c.comparison.customStart &&
        value.end === c.comparison.customEnd
      )
        return;
      setMode(String(value.days));
      if (value.days === "custom") {
        setStart(value.start);
        setEnd(value.end);
      }
      setNotice("");
    },
    { draft: true, clientId: c.id },
  );
  return (
    <section
      aria-label="Comparison controls"
      className={
        unified
          ? "mt-3 border-t border-dash-border pt-3"
          : "rounded-xl border border-dash-border bg-dash-bg p-4"
      }
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            decisionPeriods(c.timezone, {
              performanceWindowDays: mode === "custom" ? 7 : Number(mode),
              performanceCustomStart: mode === "custom" ? start : null,
              performanceCustomEnd: mode === "custom" ? end : null,
            });
          } catch (error) {
            setNotice(
              error instanceof Error ? error.message : "Choose valid dates.",
            );
            return;
          }
          if (beforeSave && !(await beforeSave())) return;
          const saved = await save({
            action: "comparison",
            days: mode === "custom" ? 7 : Number(mode),
            ...(mode === "custom"
              ? { customStart: start, customEnd: end }
              : {}),
          });
          if (saved)
            publishPerformancePeriod(
              mode === "custom"
                ? { days: "custom", start, end }
                : { days: Number(mode) as 7 | 30 },
            );
          setNotice(
            saved
              ? c.performanceEnabled
                ? unified
                  ? "Performance updated. Selections and dates remembered."
                  : "Comparison refreshed."
                : "Comparison saved. Enable performance to load data."
              : "Could not complete. See the error above.",
          );
        }}
      >
        {unified && <h4 className="mb-2 text-sm font-semibold">Date range</h4>}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {["7", "30", "custom"].map((v) => (
              <button
                key={v}
                type="button"
                disabled={busy}
                aria-pressed={mode === v}
                className={`nre-meta-date-preset ${button} ${mode === v ? "border-blue-600 bg-blue-600 text-white" : ""}`}
                onClick={() => {
                  setMode(v);
                  setNotice("");
                  if (v === "custom") setCalendarRequest((n) => n + 1);
                }}
              >
                {v === "custom" ? "Custom dates" : `Last ${v} days`}
              </button>
            ))}
          </div>
          {refreshControl}
        </div>
        {mode === "custom" && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <WizardDatePicker
              showYear
              openRequest={calendarRequest}
              label="From"
              value={start}
              disabled={busy}
              maxIso={reportCalendarYesterday(new Date(), c.timezone)}
              onChange={setStart}
            />
            <WizardDatePicker
              showYear
              label="To"
              value={end}
              disabled={busy}
              maxIso={reportCalendarYesterday(new Date(), c.timezone)}
              onChange={setEnd}
            />
          </div>
        )}
        <p className="mt-2 text-xs text-dash-ink-secondary">
          Each period is compared with the preceding equal-length period.
        </p>
        <div
          className={`mt-3 flex flex-wrap items-center gap-2 ${unified ? "justify-start" : "justify-end"}`}
        >
          <PerformanceUpdateControl
            type="submit"
            busy={busy}
            disabled={selectionDisabled || !c.linked}
            dirty={
              selectionDirty ||
              mode !==
                (c.comparison.customStart || legacyPeriod
                  ? "custom"
                  : String(c.comparison.days)) ||
              (mode === "custom" &&
                (start !==
                  (c.comparison.customStart || legacyPeriod?.startIso || "") ||
                  end !==
                    (c.comparison.customEnd || legacyPeriod?.endIso || "")))
            }
            valid={c.performanceFresh && !c.performance?.error}
            checkedAt={c.performance?.checkedAt}
          />

          {resetControl}
        </div>
        {notice && (
          <p role="status" className="mt-2 text-xs">
            {notice}
          </p>
        )}
      </form>
    </section>
  );
}
export function CampaignTargetForm({
  client: c,
  campaign,
  busy,
  save,
}: {
  client: OverviewRow;
  campaign: CampaignPerformance;
  busy: boolean;
  save: (body: object) => Promise<boolean>;
}) {
  const current = campaign.id ? c.targets[campaign.id] : undefined;
  const [cost, setCost] = useState(current?.maxCpr?.toString() ?? ""),
    [roas, setRoas] = useState(current?.minRoas?.toString() ?? ""),
    [notice, setNotice] = useState("");
  if (!campaign.id || campaign.objective === "RESULTS") return null;
  const purchase = /purchase/i.test(campaign.objective);
  return (
    <details className="mt-4 border-t border-dash-border pt-3">
      <summary className="cursor-pointer text-sm">
        Campaign targets (optional){current ? " · Saved" : ""}
      </summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const rules = { ...c.targets };
          if (!cost && !roas) delete rules[campaign.id!];
          else
            rules[campaign.id!] = {
              objective: campaign.objective,
              ...(cost ? { maxCpr: Number(cost) } : {}),
              ...(purchase && roas ? { minRoas: Number(roas) } : {}),
            };
          const saved = await save({ action: "targets", rules });
          setNotice(
            saved
              ? "Targets saved. Check Meta to assess them."
              : "Could not complete. See the error above.",
          );
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs">
            Maximum {campaign.costLabel.toLowerCase()} ({c.currency})
            <input
              className={input}
              type="number"
              min="0.01"
              step="any"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
            />
          </label>
          {purchase && (
            <label className="text-xs">
              Minimum purchase ROAS (×)
              <input
                className={input}
                type="number"
                min="0.01"
                max="10000"
                step="any"
                value={roas}
                onChange={(e) => setRoas(e.target.value)}
              />
            </label>
          )}
        </div>
        <p className="mt-2 text-xs text-dash-ink-secondary">
          Use your own agreed efficiency goals. Targets apply to this campaign,
          objective and currency. Clear both fields to remove.
        </p>
        <button disabled={busy} className={`${button} mt-3`}>
          Save targets
        </button>
        {notice && (
          <p role="status" className="mt-2 text-xs">
            {notice}
          </p>
        )}
      </form>
    </details>
  );
}
