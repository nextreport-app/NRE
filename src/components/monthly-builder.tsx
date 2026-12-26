"use client";
import { useState } from "react";
import Link from "next/link";
import type { SavedNote } from "@/lib/performance-reports/evidence";
import { useRouter } from "next/navigation";
import {
  composeMonthly,
  sources,
  type MonthlySource,
} from "@/lib/performance-reports/monthly";
import {
  reportCapturedAt,
  reportRange,
  type PerformanceReport,
} from "@/lib/performance-reports/model";
import { PerformanceReportView } from "./performance-report-view";

const fields = {
  finding: "Key finding",
  recommendation: "Recommendation",
  nextStep: "Next step and owner",
};
export function MonthPicker({
  month,
  max,
  children,
}: {
  month: string;
  max: string;
  children: React.ReactNode;
}) {
  const [value, setValue] = useState(month);
  return (
    <>
      <form className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-semibold">
          Reporting month
          <input
            type="month"
            required
            name="month"
            min="2000-01"
            max={max}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className="min-h-11 rounded-xl border border-dash-border bg-dash-card px-4 text-base"
          />
        </label>
        <button className="nre-report-action-primary">Find reports</button>
      </form>
      {value !== month && (
        <p role="status">Choose Find reports to load the selected month.</p>
      )}
      <div hidden={value !== month} className="space-y-6">
        {children}
      </div>
    </>
  );
}

export function MonthlyBuilder({
  clientId,
  client,
  month,
  range,
  options,
  branding,
  notesAvailable,
}: {
  notesAvailable: SavedNote[];
  clientId: string;
  client: { accountName: string; timezone: string };
  month: string;
  range: PerformanceReport["current"];
  options: MonthlySource[];
  branding: PerformanceReport["reportBranding"];
}) {
  const router = useRouter();
  const [extras, setExtras] = useState<string[]>([]);
  const [available, setAvailable] = useState(notesAvailable);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState({
    finding: "",
    recommendation: "",
    nextStep: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState(false);
  const chosen = options.filter((o) => picks[o.platform] === o.version);
  const preview =
    chosen.length >= 2
      ? {
          ...composeMonthly(
            client,
            range,
            chosen,
            notes,
            available.filter((n) => extras.includes(n.id)),
          ),
          reportBranding: branding,
        }
      : null;
  async function remove(id: string) {
    if (
      !window.confirm(
        "Remove this private section? Existing reports will keep their reviewed copy.",
      )
    )
      return;
    setBusy(true);
    try {
      const r = await fetch("/api/report-evidence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, remove: id }),
      });
      if (!r.ok) throw Error();
      setAvailable((current) => current.filter((n) => n.id !== id));
      setExtras((current) => current.filter((value) => value !== id));
      setReview(false);
    } catch {
      setError(
        "Could not remove this section. Reload and check your saved sections.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!preview || !review || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/clients/${encodeURIComponent(clientId)}/performance-report`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "monthly",
            month,
            evidence: extras,
            versions: chosen.map((s) => s.version),
            ...notes,
            reviewed: true,
          }),
        },
      );
      const result = await response.json();
      if (!response.ok || !result.reportId)
        throw Error(result.error || "Could not save this report.");
      router.replace(
        `/clients/${encodeURIComponent(clientId)}/reports/performance/new?reportId=${encodeURIComponent(result.reportId)}`,
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Check your report library before trying again.",
      );
      setBusy(false);
    }
  }
  return (
    <>
      <fieldset disabled={busy} className="space-y-4">
        <legend className="text-lg font-semibold">{reportRange(range)}</legend>
        <p className="text-sm text-dash-ink-secondary">
          Choose one saved version per source. Only completed reports with an
          overview or monthly ad totals appear here. We show the ten most recent
          candidates per source. Campaign names, individual page paths and
          search queries stay out of the summary.
        </p>
        <div className="grid gap-3 lg:grid-cols-3">
          {Object.entries(sources).map(([platform, label]) => {
            const matches = options.filter((o) => o.platform === platform);
            const pick = matches.find((o) => o.version === picks[platform]);
            const query = new URLSearchParams({
              client: clientId,
              period: "custom",
              start: range.startIso,
              end: range.endIso,
            });
            const href =
              platform === "META"
                ? `/clients/${clientId}/reports/new`
                : `/performance/${platform === "GA4" ? "google-analytics" : "search-console"}?${query}`;
            return (
              <section
                key={platform}
                className="min-w-0 space-y-3 rounded-2xl border border-dash-border bg-dash-card p-4"
              >
                <h2 className="font-semibold">{label}</h2>
                {matches.length ? (
                  <select
                    aria-label={label + " version"}
                    className="min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-2 text-base"
                    value={picks[platform] ?? ""}
                    onChange={(e) => {
                      setPicks({ ...picks, [platform]: e.target.value });
                      setReview(false);
                    }}
                  >
                    <option value="">Exclude this source</option>
                    {matches.map((o, i) => (
                      <option key={o.version} value={o.version}>
                        Version {i + 1} · {reportCapturedAt(o.captured, o.zone)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-sm text-dash-ink-secondary">
                    No eligible report for this month.
                  </p>
                )}
                {pick && (
                  <div className="break-words text-sm">
                    <strong>{pick.name}</strong>
                    <p>{pick.property}</p>
                    <p>
                      {platform === "META" ? "Saved" : "Checked"}{" "}
                      {reportCapturedAt(pick.captured, pick.zone)} · {pick.zone}
                    </p>
                  </div>
                )}
                {platform === "SEARCH_CONSOLE" && (
                  <p className="text-sm text-dash-ink-secondary">
                    Search data can lag by a few days. Check that the month is
                    complete.
                  </p>
                )}
                <Link
                  href={href}
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-dash-accent"
                >
                  {platform === "META"
                    ? "Create a monthly ad report"
                    : "Open dashboard"}{" "}
                  →
                </Link>
              </section>
            );
          })}
        </div>
        <section className="space-y-3 rounded-2xl border border-dash-border bg-dash-card p-5">
          <h2 className="text-lg font-semibold">
            Optional supporting sections
          </h2>
          <p className="text-sm text-dash-ink-secondary">
            Save a result in Social Stats, Content Coach, Leads &amp; revenue or
            Compass. Windows ending this month appear here. Review the source
            dates and choose up to five. Follow-up dates stay private.
          </p>
          {available.map(({ id, note, stale, dueDate }) => (
            <details
              key={id}
              className="rounded-xl border border-dash-border p-3 text-sm"
            >
              <summary className="cursor-pointer font-semibold">
                {extras.includes(id) ? "Included · " : ""}
                {note.title} · {note.start} – {note.end}
              </summary>
              <p className="my-2">
                Checked {reportCapturedAt(note.checkedAt, note.zone)} ·{" "}
                {note.zone}
                {dueDate ? " · Follow up " + dueDate : ""}
              </p>
              {note.rows.map(([name, value], i) => (
                <p className="break-words" key={i}>
                  {name} · {value}
                </p>
              ))}
              {note.recommendation && <p>Next step · {note.recommendation}</p>}
              {stale && (
                <p className="mt-2 font-semibold">
                  Historical snapshot. Check the dated evidence before including
                  it.
                </p>
              )}
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={extras.includes(id)}
                  disabled={!extras.includes(id) && extras.length >= 5}
                  onChange={(e) => {
                    setReview(false);
                    setExtras(
                      e.target.checked
                        ? [...extras, id]
                        : extras.filter((item) => item !== id),
                    );
                  }}
                />
                I reviewed this evidence and want it included.
              </label>
              <button
                type="button"
                className="min-h-11 font-semibold text-dash-accent"
                onClick={() => remove(id)}
              >
                Remove saved section
              </button>
            </details>
          ))}
        </section>
        {preview && (
          <section className="space-y-3 rounded-2xl border border-dash-border bg-dash-card p-5">
            <h2 className="text-lg font-semibold">
              What should the client know?
            </h2>
            <p className="text-sm text-dash-ink-secondary">
              Optional, visible in the report. Keep each note under 160
              characters and leave out personal data.
            </p>
            {Object.entries(fields).map(([key, label]) => (
              <label key={key} className="grid gap-1 text-sm font-semibold">
                {label}
                <input
                  maxLength={160}
                  className="min-h-11 w-full rounded-xl border border-dash-border bg-dash-bg px-3 text-base font-normal"
                  value={notes[key as keyof typeof fields]}
                  onChange={(e) => {
                    setNotes({ ...notes, [key]: e.target.value });
                    setReview(false);
                  }}
                />
              </label>
            ))}
          </section>
        )}
      </fieldset>
      <p role="status" className="text-sm font-semibold">
        {chosen.length} of 3 sources included
        {!preview && " · Select at least two to preview."}
      </p>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <>
          <h2 className="text-lg font-semibold">Client preview</h2>
          <PerformanceReportView data={preview} embedded />
          <section className="space-y-3 rounded-2xl border border-dash-border bg-dash-card p-5">
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                className="size-5 shrink-0"
                checked={review}
                disabled={busy}
                onChange={(e) => setReview(e.target.checked)}
              />
              I reviewed the dates, figures and excluded sources.
            </label>
            <p className="text-sm text-dash-ink-secondary">
              This creates one report. You choose whether to share or send it
              afterwards.
            </p>

            <button
              onClick={save}
              disabled={!review || busy}
              className="nre-report-action-primary disabled:opacity-50"
            >
              {busy ? "Creating report…" : "Create private report"}
            </button>
          </section>
        </>
      )}
    </>
  );
}
