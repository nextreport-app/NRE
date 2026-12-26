"use client";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import {
  formatSchedulePeriod,
  nextScheduledAt,
  periodForOccurrence,
  scheduleSettingsSchema,
  type ScheduleSettings,
} from "@/lib/report-schedules/calendar";
import {
  monthlyKind,
  monthlySourceLabels,
  type MonthlySources,
  type SourceChoices,
} from "@/lib/report-schedules/monthly-settings";

const sourceNames = {
  ga4PropertyId: "Google Analytics 4",
  gscSiteUrl: "Search Console",
  metaAdAccountId: "Meta Ads · all campaigns",
};
type Field = keyof SourceChoices;
const keys = Object.keys(sourceNames) as Field[];
type Mode = "ga4PropertyId" | "gscSiteUrl" | "unified";
const input =
  "mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-dash-border bg-dash-bg px-3 py-2 text-base text-dash-ink";
type Saved = {
  id: string;
  updatedAt: string;
  enabled: boolean;
  settings: ScheduleSettings;
};

export function MonthlyScheduleForm({
  clientId,
  timezone,
  sources,
  saved,
  busy,
  error,
  save,
  cancel,
}: {
  clientId: string;
  timezone: string;
  sources: SourceChoices;
  saved?: Saved;
  busy: boolean;
  error?: string;
  save: (body: Record<string, unknown>) => Promise<boolean>;
  cancel: () => void;
}) {
  const initial = saved?.settings;
  // Keep the originally opened version for the entire edit. Polling can replace
  // the saved prop while a different tab is updating the same schedule.
  const [editVersion] = useState(saved?.updatedAt);
  const [mode, setMode] = useState<Mode>(
    initial?.monthly
      ? monthlyKind(initial.monthly)
      : sources.ga4PropertyId || !sources.gscSiteUrl
        ? "ga4PropertyId"
        : "gscSiteUrl",
  );
  const [selected, setSelected] = useState<Field[]>(
    keys.filter(
      (k) =>
        sources[k] &&
        (initial?.monthly ? initial.monthly[k] : k !== "metaAdAccountId"),
    ),
  );
  const [day, setDay] = useState(String(initial?.monthDay ?? 5));
  const [time, setTime] = useState(initial?.time ?? "09:00");
  const [offset, setOffset] = useState(initial?.monthsBack ?? 1);
  const [recipients, setRecipients] = useState(
    initial?.recipients.join(", ") ?? "",
  );
  const [confirmed, setConfirmed] = useState("");
  const requestId = useRef("");
  const included = mode === "unified" ? selected : [mode];
  const monthly: MonthlySources = {};
  for (const k of included) if (sources[k]) monthly[k] = sources[k];
  const validSources =
    mode === "unified"
      ? monthlySourceLabels(monthly).length >= 2
      : !!sources[mode];
  const timing = {
    cadence: "MONTHLY",
    reportType: "MONTHLY",
    monthly,
    monthsBack: offset,
    timezone,
    monthDay: Number(day),
    time,
  };
  const settings = scheduleSettingsSchema.safeParse({
    ...timing,
    recipients: recipients
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter(Boolean),
  });
  const signature = JSON.stringify([timing, recipients]);
  const stale = !!saved && editVersion !== saved.updatedAt;
  const approved = !stale && signature === confirmed;
  const preview = scheduleSettingsSchema.safeParse({
    ...timing,
    recipients: ["preview@example.test"],
  });
  const due =
    validSources && preview.success ? nextScheduledAt(preview.data) : null;
  const changed =
    initial?.monthly &&
    keys.some((k) => initial.monthly?.[k] && initial.monthly[k] !== sources[k]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!approved || !validSources || !settings.success || busy) return;
    if (!requestId.current) requestId.current = crypto.randomUUID();
    const ok = await save({
      action: "saveMonthly",
      settings: settings.data,
      requestId: requestId.current,
      ...(saved
        ? { scheduleId: saved.id, expectedUpdatedAt: editVersion }
        : {}),
      reviewed: true,
    });
    if (ok) cancel();
  }
  return (
    <form onSubmit={submit} className="space-y-5 [overflow-wrap:anywhere]">
      {stale && (
        <p role="alert">
          This schedule changed while you were editing. Cancel and reopen it to
          review the latest settings.
        </p>
      )}
      <fieldset
        disabled={busy || stale}
        className="min-w-0 space-y-4"
        onChange={() => setConfirmed("")}
      >
        <legend className="text-lg font-semibold">
          {saved ? "Edit monthly draft" : "Set up a monthly draft"}
        </legend>
        <label className="block text-sm font-medium">
          Report
          <select
            className={input}
            disabled={!!saved}
            value={mode}
            onChange={(e) => setMode(e.target.value as Mode)}
          >
            <option value="ga4PropertyId">Google Analytics 4</option>
            <option value="gscSiteUrl">Search Console</option>
            <option value="unified">Unified monthly report</option>
          </select>
        </label>
        <div className="rounded-xl border border-dash-border p-4 text-sm">
          <p className="font-semibold">
            {mode === "unified"
              ? "Choose two or three sources"
              : "Connected source"}
          </p>
          {changed && (
            <p role="alert">
              A connection changed. Check the new selection before saving.
            </p>
          )}
          {keys
            .filter((k) => mode === "unified" || mode === k)
            .map((k) => (
              <label key={k} className="flex min-h-11 items-center gap-3">
                {mode === "unified" && (
                  <input
                    type="checkbox"
                    className="h-5 w-5 shrink-0"
                    disabled={!sources[k]}
                    checked={!!sources[k] && selected.includes(k)}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, k]
                          : selected.filter((x) => x !== k),
                      )
                    }
                  />
                )}
                <span>
                  {sourceNames[k]} · {sources[k] ?? "Not connected"}
                </span>
              </label>
            ))}
          <Link
            className="inline-flex min-h-11 items-center font-semibold text-dash-accent underline"
            href={`/clients/${encodeURIComponent(clientId)}#provider-connections`}
          >
            Manage connections →
          </Link>
          <p>
            {mode === "unified"
              ? "Each source gets a separate table of totals for the same month. Missing data stops the draft. Saved notes and optional sections stay private."
              : "Includes the overview, daily trend and available breakdowns. Search queries and page titles stay private."}
          </p>
        </div>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <label className="min-w-0 text-sm font-medium">
            Day of month
            <select
              className={input}
              value={day}
              onChange={(e) => setDay(e.target.value)}
            >
              {Array.from({ length: 31 }, (_, i) => (
                <option key={i + 1}>{i + 1}</option>
              ))}
            </select>
          </label>
          <label className="min-w-0 text-sm font-medium">
            Preparation time · {timezone}
            <input
              className={input}
              type="time"
              required
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </label>
        </div>
        <label className="block text-sm font-medium">
          Report period
          <select
            className={input}
            value={offset}
            onChange={(e) => setOffset(e.target.value === "2" ? 2 : 1)}
          >
            <option value={1}>Previous full month</option>
            <option value={2}>Month before last</option>
          </select>
        </label>
        {due && preview.success && (
          <div className="rounded-xl bg-dash-bg p-4 text-sm" aria-live="polite">
            <p className="font-semibold">
              {saved && !saved.enabled
                ? "If resumed today"
                : "Next scheduled check"}{" "}
              ·{" "}
              {new Intl.DateTimeFormat("en-GB", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: timezone,
              }).format(due)}
            </p>
            <p>
              Report dates ·{" "}
              {formatSchedulePeriod(periodForOccurrence(preview.data, due))}
            </p>
            {Number(day) > 28 && <p>Shorter months use their last day.</p>}
            <p>
              {monthly.gscSiteUrl
                ? "Search Console runs wait until the entire month clears its three-day Pacific reporting delay."
                : "Preparation waits for the full month to close."}
            </p>
          </div>
        )}
        <label className="block text-sm font-medium">
          Recipients when you choose Send
          <input
            className={input}
            type="text"
            inputMode="email"
            autoComplete="off"
            required
            placeholder="recipient@example.com"
            value={recipients}
            onChange={(e) => setRecipients(e.target.value)}
          />
          <span className="mt-1 block font-normal">
            Enter up to five email addresses, separated by commas.
          </span>
        </label>
        {!validSources && (
          <p role="status">
            {mode === "unified"
              ? "Choose at least two connected sources."
              : "Connect this source to continue."}
          </p>
        )}
        {validSources && !!recipients && !settings.success && (
          <p role="alert">
            Check the time and enter up to five valid email addresses.
          </p>
        )}
      </fieldset>
      <p className="text-sm">
        Each draft uses one report from your allowance. Only you receive the
        review notice. You must approve each draft and choose Send before anyone
        else receives it.
      </p>
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input
          type="checkbox"
          className="h-5 w-5 shrink-0"
          disabled={busy || stale || !validSources || !settings.success}
          checked={approved}
          onChange={(e) => setConfirmed(e.target.checked ? signature : "")}
        />
        I checked the sources, timing and recipients.
      </label>
      {error && (
        <p role="alert" className="text-sm text-dash-error">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          className="nre-report-action-primary min-h-11 disabled:opacity-50"
          type="submit"
          disabled={!approved || busy || !validSources || !settings.success}
        >
          {busy
            ? "Saving…"
            : saved
              ? saved.enabled
                ? "Save changes"
                : "Save and keep paused"
              : "Schedule monthly draft"}
        </button>
        <button
          className="nre-report-action-secondary min-h-11"
          type="button"
          onClick={cancel}
          disabled={busy}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
