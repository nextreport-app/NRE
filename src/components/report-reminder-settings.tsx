"use client";
import {
  ROUTINE_SOURCES,
  routineTypes,
  routineAvailable,
} from "@/lib/reporting-desk/workflow";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { TIMEZONES } from "@/lib/validators/client";
import { localDate } from "@/lib/report-schedules/calendar";
import {
  firstMonthlyReminder,
  reminderStatus,
  type ReminderView,
} from "@/lib/report-reminders/model";
import { clientActivityDate } from "@/lib/client-card-summary";
import { WizardDatePicker } from "./report-upload-wizard/ui/wizard-date-picker";
const field =
  "mt-1 min-h-11 w-full rounded-lg border border-dash-border bg-dash-bg px-3 py-2 text-sm text-dash-ink";
const button =
  "inline-flex min-h-11 items-center justify-center rounded-xl border border-dash-border px-4 py-2 text-sm font-semibold disabled:opacity-50";
function AlarmIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="16" cy="17" r="10" />
      <path d="M16 11v6l4 2M8 25l-2 3m18-3 2 3M11 4 7 2 2 7l3 3m16-6 4-2 5 5-3 3M16 4V2" />
    </svg>
  );
}
export function ReportReminderSettings({
  clientId,
  timezone,
  initial,
  lastSentAt,
  now,
  namedRoutine,
  onSaved,
}: {
  clientId: string;
  timezone: string;
  initial: ReminderView | null;
  lastSentAt: string | null;
  now: string;
  namedRoutine?: { id?: string; name: string };
  onSaved?: () => void;
}) {
  const router = useRouter();
  const [routineName, setRoutineName] = useState(namedRoutine?.name ?? "");
  const [creationId] = useState(() =>
    namedRoutine && !namedRoutine.id ? crypto.randomUUID() : undefined,
  );
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const defaultDate = new Date(now);

  const supported = [
    "WEEKLY",
    "FORTNIGHTLY",
    "MONTHLY_FIXED",
    "CUSTOM",
    "MONTHLY",
    "ONCE",
  ];
  const legacy = !!initial && !supported.includes(initial.cadence);
  const [cadence, setCadence] = useState(
    initial && supported.includes(initial.cadence)
      ? initial.cadence === "CUSTOM" && initial.intervalDays === 30
        ? "DAYS_30"
        : initial.cadence
      : initial?.cadence === "MONTHLY"
        ? "MONTHLY_FIXED"
        : "WEEKLY",
  );
  const [customDays, setCustomDays] = useState(initial?.intervalDays ?? 30);
  const intervalDays =
    cadence === "FORTNIGHTLY"
      ? 14
      : cadence === "WEEKLY"
        ? 7
        : cadence === "DAYS_30"
          ? 30
          : customDays;
  const [reportPlatform, setPlatform] = useState(
    initial?.reportPlatform ?? "META",
  );
  const [reportType, setReportType] = useState(initial?.reportType ?? "WEEKLY");
  const [monthDay, setMonthDay] = useState(initial?.monthDay ?? 1);
  const [zone, setZone] = useState(initial?.timezone ?? timezone);
  const [date, setDate] = useState(
    initial
      ? localDate(new Date(initial.nextDueAt), initial.timezone)
      : localDate(defaultDate, timezone),
  );
  const [time, setTime] = useState(initial?.time ?? "09:00");
  const [lead, setLead] = useState(Math.min(initial?.leadDays ?? 0, 3));
  const [email, setEmail] = useState(initial?.emailEnabled ?? false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const monthly = cadence === "MONTHLY_FIXED";
  const monthlyDate =
    monthly &&
    initial?.cadence === cadence &&
    initial.monthDay === monthDay &&
    initial.timezone === zone
      ? localDate(new Date(initial.nextDueAt), zone)
      : localDate(
          firstMonthlyReminder(new Date(now), monthDay, time, zone),
          zone,
        );
  const firstDate = monthly ? monthlyDate : date;
  const summary =
    cadence === "ONCE"
      ? "This task closes after one confirmed send."
      : cadence === "MONTHLY"
        ? "The next task is due one calendar month after sending; shorter months use their last day."
        : monthly
          ? `Remind me on day ${monthDay} of every month. Shorter months use their last day.`
          : `The next task is due ${intervalDays} days after the report is sent. Calendar-month routines follow the calendar instead.`;
  async function action(body: unknown, message: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/clients/${clientId}/${namedRoutine ? "reporting-routines" : "report-reminder"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            namedRoutine &&
              typeof body === "object" &&
              body &&
              "settings" in body
              ? {
                  action: "save",
                  routineId: namedRoutine.id,
                  creationId,
                  input: { name: routineName, settings: body.settings },
                }
              : body,
          ),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw Error(result.error ?? "Could not update reminder.");
      setNotice(message);
      onSaved?.();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update reminder.");
    } finally {
      setBusy(false);
    }
  }
  const hour = Number(time.slice(0, 2));
  return (
    <div className="mt-5 space-y-4">
      <form
        className="nre-reminder-form space-y-5 rounded-2xl border border-dash-border bg-dash-card p-5 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void action(
            {
              action: "save",
              settings: {
                expectedCycleToken: initial?.cycleToken ?? null,
                reportPlatform,
                reportType,
                cadence: cadence === "DAYS_30" ? "CUSTOM" : cadence,
                intervalDays,
                ...(monthly ? { monthDay } : {}),
                firstDate,
                time,
                timezone: zone,
                leadDays: lead,
                emailEnabled: namedRoutine ? false : email,
                enabled: namedRoutine ? enabled : true,
              },
            },
            "Reporting routine saved. You’ll see it in To send.",
          );
        }}
      >
        <div className="nre-reminder-heading -mx-5 -mt-5 flex items-start gap-4 rounded-t-2xl border-b border-dash-border px-5 py-6 sm:-mx-6 sm:-mt-6 sm:px-6">
          <span className="nre-reminder-alarm flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border">
            <AlarmIcon className="h-8 w-8" />
          </span>
          <div className="min-w-0">
            <p className="nre-reminder-eyebrow mb-1 text-[10px] font-semibold uppercase tracking-[.16em]">
              Your reporting routine
            </p>
            <h2 className="text-lg font-semibold">
              {namedRoutine ? namedRoutine.id ? "Edit this reporting routine" : "Add a reporting routine" : "Set this client’s reporting routine"}
            </h2>
            <p className="mt-1 text-sm text-dash-ink-secondary">
              {namedRoutine ? "Choose a name, report and due date. Other routines keep their settings." : "Choose what to send and when. Prepare reports manually or use the automation settings for this client."}
            </p>
          </div>
        </div>
        {namedRoutine && (
          <div className="space-y-3">
            <label className="block text-sm font-medium">
              Routine name
              <input
                required
                maxLength={80}
                className={field}
                value={routineName}
                onChange={(e) => setRoutineName(e.target.value)}
                placeholder="e.g. Monthly performance review"
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              Routine active
            </label>
            <p className="text-xs text-dash-ink-secondary">
              This task has its own due date. Mark it as sent, or select it when
              emailing a matching saved report. Automatic draft schedules remain
              in Automation settings.
            </p>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Report source
            <select
              className={field}
              value={reportPlatform}
              onChange={(e) => {
                setPlatform(e.target.value);
                setReportType(
                  ["GA4", "SEARCH_CONSOLE"].includes(e.target.value)
                    ? "WEBSITE"
                    : "WEEKLY",
                );
              }}
            >
              {!ROUTINE_SOURCES.some(
                (source) => source.value === reportPlatform,
              ) && (
                <option value={reportPlatform} disabled>
                  {reportPlatform} · currently unavailable
                </option>
              )}
              {ROUTINE_SOURCES.map((source) => (
                <option key={source.value} value={source.value}>
                  {source.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium">
            Report type
            <select
              className={field}
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
            >
              {!routineTypes(reportPlatform).some(
                (type) => type.value === reportType,
              ) && (
                <option
                  value={reportType}
                  disabled={!routineAvailable(reportPlatform, reportType)}
                >
                  {reportType} · saved routine
                </option>
              )}
              {routineTypes(reportPlatform).map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block text-sm font-medium">
          Repeat
          <select
            aria-label="Repeat"
            className={field}
            value={cadence}
            onChange={(e) => setCadence(e.target.value)}
          >
            <option value="WEEKLY">Every 7 days</option>
            <option value="FORTNIGHTLY">Every 2 weeks</option>
            <option value="DAYS_30">Every 30 days</option>
            <option value="CUSTOM">Custom interval</option>
            <option value="MONTHLY_FIXED">Monthly on a fixed day</option>
            <option value="MONTHLY">One calendar month after sending</option>
            <option value="ONCE">One time</option>
          </select>
        </label>
        {cadence === "CUSTOM" && (
          <label className="block text-sm font-medium">
            Days between reports
            <input
              className={field}
              type="number"
              min={1}
              max={365}
              required
              value={customDays}
              onChange={(e) => setCustomDays(Number(e.target.value))}
            />
          </label>
        )}
        <p className="text-sm text-dash-ink-secondary">{summary}</p>
        {legacy && (
          <p className="text-sm text-dash-ink-secondary">
            Your existing reminder stays active as saved. Saving this form
            replaces it with the frequency above.
          </p>
        )}
        {initial && initial.leadDays > 3 && (
          <p className="text-sm text-dash-ink-secondary">
            Saving changes the advance notice to 3 days before.
          </p>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          {monthly ? (
            <label className="text-sm font-medium">
              Day of the month
              <select
                className={field}
                value={monthDay}
                onChange={(e) => setMonthDay(Number(e.target.value))}
              >
                {Array.from({ length: 31 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="min-w-0 [&_[role=dialog]]:max-w-full">
              <WizardDatePicker
                label={initial ? "Next report due" : "First report due"}
                value={date}
                onChange={setDate}
                showYear
              />
            </div>
          )}
          <fieldset>
            <legend className="text-sm font-medium">
              At what time? · 24-hour
            </legend>
            <div className="mt-1 flex min-h-11 items-center gap-2 rounded-lg border border-dash-border bg-dash-bg px-3 py-2">
              <svg
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-dash-ink-secondary"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
              <select
                aria-label="Reminder hour"
                className="min-h-8 flex-1 bg-dash-bg text-sm text-dash-ink"
                value={hour}
                onChange={(e) =>
                  setTime(e.target.value.padStart(2, "0") + time.slice(2))
                }
              >
                {Array.from({ length: 24 }, (_, i) => (
                  <option key={i} value={i}>
                    {String(i).padStart(2, "0")}
                  </option>
                ))}
              </select>
              <span aria-hidden="true">:</span>
              <select
                aria-label="Reminder minute"
                className="min-h-8 flex-1 bg-dash-bg text-sm text-dash-ink"
                value={time.slice(3)}
                onChange={(e) => setTime(time.slice(0, 3) + e.target.value)}
              >
                {Array.from({ length: 60 }, (_, i) => (
                  <option key={i} value={String(i).padStart(2, "0")}>
                    {String(i).padStart(2, "0")}
                  </option>
                ))}
              </select>
            </div>
          </fieldset>
        </div>
        <div
          className="nre-reminder-preview flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-4"
          aria-live="polite"
        >
          <div>
            <p className="nre-reminder-eyebrow mb-1 text-xs font-medium">
              {initial || monthly ? "Next reminder" : "Reminder starts"}
            </p>
            <strong className="text-base font-semibold text-dash-ink">
              {clientActivityDate(firstDate + "T12:00:00Z", "UTC", false)}
            </strong>
            <p className="mt-1 break-all text-xs text-dash-ink-secondary">
              {zone}
            </p>
          </div>
          <span className="nre-reminder-time rounded-lg border px-3 py-2 font-mono text-xl font-semibold tabular-nums">
            {time}
          </span>
        </div>
        {!namedRoutine && (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={namedRoutine ? false : email}
                disabled={!!namedRoutine}
                onChange={(e) => setEmail(e.target.checked)}
              />
              Also remind me by email
            </label>
            <p className="text-xs text-dash-ink-secondary">
              Shown in To send. Optional emails go to you, never to the client.
            </p>
          </>
        )}
        <details className="rounded-lg border border-dash-border p-3">
          <summary className="cursor-pointer text-sm font-medium">
            More options
          </summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <label className="text-sm">
              Time zone
              <select
                aria-label="Time zone"
                className={field}
                value={zone}
                onChange={(e) => setZone(e.target.value)}
              >
                {[...new Set([timezone, zone, ...TIMEZONES])].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Show on my dashboard
              <select
                className={field}
                value={lead}
                onChange={(e) => setLead(Number(e.target.value))}
              >
                {[0, 1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n === 0
                      ? "On the reminder date"
                      : `${n} ${n === 1 ? "day" : "days"} before`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="mt-3 text-xs text-dash-ink-secondary">
            {namedRoutine
              ? "Additional routines are tracked in To send; their email notifications are not enabled."
              : "Emails arrive around the selected time. You may also get an advance email if selected above, and one follow-up if overdue."}
          </p>
        </details>
        <button
          disabled={busy}
          className={`${button} bg-dash-accent text-[#102033]`}
        >
          {busy
            ? "Saving…"
            : !namedRoutine && initial && !initial.enabled
              ? "Save & activate routine"
              : "Save routine"}
        </button>
      </form>
      {initial && !namedRoutine && (
        <section className="rounded-xl border border-dash-border p-4">
          <p className="text-sm font-medium">
            {reminderStatus(initial, new Date(now)).label}
          </p>
          {lastSentAt && (
            <p className="mt-1 text-xs text-dash-ink-secondary">
              Last sent:{" "}
              {clientActivityDate(lastSentAt, initial.timezone, true)}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy}
              className={button}
              onClick={() =>
                void action(
                  { action: "toggle", enabled: !initial.enabled },
                  initial.enabled ? "Reminder paused." : "Reminder resumed.",
                )
              }
            >
              {initial.enabled ? "Pause reminder" : "Resume reminder"}
            </button>
          </div>
          <p className="mt-2 text-xs text-dash-ink-secondary">
            Sent outside NextReport? Use Mark as sent in To send.
            {initial.cadence !== "ONCE" &&
              " Day intervals restart after sending; fixed monthly alarms keep their chosen day."}
          </p>
        </section>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-dash-ink-secondary">
          {notice}
        </p>
      )}
    </div>
  );
}
