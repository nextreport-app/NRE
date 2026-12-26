"use client";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
import { scheduleReportLabel } from "@/lib/report-schedules/cadence";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ScheduleCheck } from "./schedule-check";
import { MetaClientAccountSelector } from "./meta-client-account-selector";
import { formatSchedulePeriod, periodForOccurrence, type ScheduleSettings } from "@/lib/report-schedules/calendar";
interface Run {
  id: string;
  status: string;
  dueAt: string;
  error: string | null;
  sourceSessionId: string | null;
  settings: ScheduleSettings;
  report: null | {
    id: string;
    status: string;
    displayName: string | null;
    approvedAt: string | null;
    slidesUrl: string | null;
    shareToken: string | null;
    digest: string | null;
  };
}
interface Schedule {
  id: string;
  enabled: boolean;
  nextRunAt: string;
  settings: ScheduleSettings;
  runs: Run[];
}
interface View {
  linked: boolean;
  timezone: string;
  folderId: string | null;
  health: { configured: boolean; healthy: boolean; lastTickAt: string | null };
  schedules: Schedule[];
}
const button =
  "inline-flex min-h-11 items-center justify-center rounded-xl border border-dash-border px-4 py-2 text-sm font-medium hover:border-dash-accent focus-visible:outline-2 focus-visible:outline-dash-accent disabled:cursor-not-allowed disabled:opacity-50";
export function ScheduledReportsCard({
  clientId,
  clientName = "this client",
  hasCompletedReport = true,
}: {
  clientId: string;
  clientName?: string;
  hasCompletedReport?: boolean;
}) {
  const [view, setView] = useState<View | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [reviewed, setReviewed] = useState<Record<string, string>>({});
  const url = `/api/clients/${encodeURIComponent(clientId)}/report-schedules`;
  const load = useCallback(async () => {
    const r = await fetchWithTimeout(url, { cache: "no-store" });
    const data = await r.json();
    if (!r.ok) throw Error(data.error ?? "Schedules could not load.");
    setView(data as View);
    setError("");
  }, [url]);
  const pending = view?.schedules.some((s) =>
    s.runs.some((r) =>
      ["PENDING", "PREPARING", "GENERATING", "SENDING"].includes(r.status),
    ),
  );
  useEffect(() => {
    const refresh = () => void load().catch((e) => setError(requestErrorMessage(e, "Schedules could not load.")));
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [load]);
  useEffect(() => {
    const timer = setInterval(
      () => {
        if (document.visibilityState === "visible")
          void load().catch(() =>
            setError(
              "Could not update draft status. Reopen this page to try again.",
            ),
          );
      },
      pending ? 8000 : 30000,
    );
    return () => clearInterval(timer);
  }, [load, pending]);
  async function action(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetchWithTimeout(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error ?? "Schedule update failed.");
      if (data.pending)
        setNotice("Delivery is queued. Its status will update here.");
      else if (body.action === "toggle")
        setNotice(
          body.enabled
            ? "Schedule resumed. You’ll review each draft before sending it."
            : "Schedule paused.",
        );
      else if (body.action === "prepare")
        setNotice(
          "Your report is being generated. We’ll notify you when it’s ready to review.",
        );
      else if (body.action === "sendReviewed" || body.action === "send")
        setNotice("Report sent.");
      await load();
      return true;
    } catch (e) {
      setError(requestErrorMessage(e, "Schedule update failed."));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      id="scheduled-reports"
      className="nre-client-automation space-y-5 text-dash-ink"
    >
      <div className="nre-automation-start">
        <div>
          <h2 className="text-xl font-semibold">
            {hasCompletedReport || view?.schedules.length ? "Schedule a report draft" : "Create your first Meta Ads report"}
          </h2>
          <p className="mt-2 text-sm">
            {hasCompletedReport || view?.schedules.length
              ? "Choose your Meta Ads campaigns and metrics, then set how often and when to prepare the draft."
              : "Once you generate a report for this client, you can schedule weekly or monthly drafts."}
          </p>
        </div>
        <Link
          href={hasCompletedReport || view?.schedules.length ? `/clients/${clientId}/reports/new?automate=WEEKLY` : `/clients/${clientId}/reports/new`}
          className="nre-report-action-primary"
        >
          {hasCompletedReport || view?.schedules.length ? "Set up schedule →" : "Create first report →"}
        </Link>
      </div>
      {!view && !error && <p role="status">Loading your schedules…</p>}
      {view && !view.linked && (
        <MetaClientAccountSelector
          clientId={clientId}
          clientName={clientName}
          busy={busy}
          onLinked={load}
          onActivity={setBusy}
        />
      )}
      {view && !view.health.healthy && (
        <p
          className="rounded-xl border border-amber-400/50 bg-amber-100/20 p-4 text-sm"
          role="status"
        >
          Automatic preparation is currently unavailable. New setups can be
          saved, but drafts will not prepare until the scheduling service
          reconnects. Existing drafts remain below.
        </p>
      )}
      {error && (
        <p role="alert" className="text-dash-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border border-dash-border p-4">
          {notice}
        </p>
      )}
      {view && !view.schedules.length && (
        <section className="nre-automation-empty">
          <h3>No reports scheduled yet</h3>
          <p>
            Start with the setup above. When a draft is ready, we’ll email you
            and show it here for review. No client email is sent automatically.
          </p>
        </section>
      )}
      {view?.schedules.map((s) => (
        <article key={s.id} className="nre-automation-saved">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">
              {scheduleReportLabel(s.settings)} report
            </h2>
            <span className="rounded-full border border-dash-border px-3 py-1 text-sm">
              {s.enabled
                ? view.health.healthy
                  ? "Scheduled"
                  : "Waiting for service"
                : "Paused"}
            </span>
          </header>
          <p className="mt-3">
            {s.settings.intervalDays
              ? `Every ${s.settings.intervalDays} day${s.settings.intervalDays === 1 ? "" : "s"}`
              : s.settings.cadence === "MONTHLY"
                ? `On day ${s.settings.monthDay} each month`
                : s.settings.cadence === "DAILY"
                  ? "Every day"
                  : s.settings.cadence === "FORTNIGHTLY"
                    ? "Every 14 days"
                    : `Every ${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][s.settings.weekday]}`}{" "}
            at {s.settings.time} · {s.settings.timezone}
          </p>
          <p className="mt-2 text-sm text-dash-ink-secondary">
            {s.settings.reportDays
              ? `Previous ${s.settings.reportDays} complete days`
              : s.settings.cadence === "MONTHLY"
                ? s.settings.monthsBack === 2 ? "Month before last" : "Previous complete calendar month"
                : s.settings.cadence === "DAILY"
                  ? "Previous complete day"
                  : s.settings.cadence === "FORTNIGHTLY"
                    ? "Previous 14 complete days"
                    : "Previous 7 complete days"}{" "}
            ·{" "}
            {s.settings.campaignNames.length
              ? `${s.settings.campaignNames.length} selected ${s.settings.campaignNames.length === 1 ? "campaign" : "campaigns"}`
              : "All campaigns"}{" "}
            ·{" "}
            {s.settings.wizardOptions
              ? "Saved objectives and metrics"
              : "Default report settings"}
          </p>
          <p className="mt-2 text-sm">
            Client recipients: {s.settings.recipients.join(", ")}
          </p>
          {s.enabled && (
            <p className="mt-2 text-sm">
              Next draft:{" "}
              {new Intl.DateTimeFormat("en", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: s.settings.timezone,
              }).format(new Date(s.nextRunAt))}
              {" · Covers "}{formatSchedulePeriod(periodForOccurrence(s.settings, new Date(s.nextRunAt)))}
            </p>
          )}
          <ScheduleCheck key={JSON.stringify([s.id,s.settings,s.nextRunAt])} clientId={clientId} scheduleId={s.id}/>
          <div className="mt-4 flex flex-wrap gap-3">
            {["WEEKLY", "MONTHLY"].includes(s.settings.cadence) && (
              <Link
                className="nre-report-action-secondary"
                href={`/clients/${clientId}/reports/new?automate=${s.settings.cadence === "MONTHLY" ? "MONTHLY" : "WEEKLY"}&scheduleId=${encodeURIComponent(s.id)}&reportType=${encodeURIComponent(s.settings.reportType ?? s.settings.cadence)}`}
              >
                Edit report & schedule
              </Link>
            )}
            <button
              className={button}
              disabled={busy || (!s.enabled && !view.health.healthy)}
              onClick={() =>
                void action({
                  action: "toggle",
                  scheduleId: s.id,
                  enabled: !s.enabled,
                })
              }
            >
              {s.enabled ? "Pause" : "Resume"}
            </button>
          </div>
          <div className="mt-5 space-y-4 border-t border-dash-border pt-4">
            <h3 className="font-semibold">Prepared reports</h3>
            {!s.runs.length && (
              <p className="text-sm text-dash-ink-secondary">
                Your first draft will appear here when it is ready. We’ll also
                email you.
              </p>
            )}
            {s.runs.map((r) => (
              <div key={r.id} className="nre-automation-run">
                <p className="font-semibold">
                  {r.report?.displayName ?? "Scheduled report"}
                </p>
                <p className="mt-1 text-sm">
                  {formatSchedulePeriod(periodForOccurrence(r.settings, new Date(r.dueAt)))}
                </p>
                <p className="mt-1 text-sm">
                  {r.status === "READY"
                    ? "Ready to review"
                    : r.status === "FAILED"
                      ? "Needs attention"
                      : r.status === "SENT"
                        ? "Sent"
                        : r.status.toLowerCase().replaceAll("_", " ")}
                </p>
                {r.error && (
                  <p className="mt-2 text-sm text-dash-error">{r.error}</p>
                )}
                {r.report?.status === "COMPLETE" && (
                  <a
                    className="mt-3 nre-report-action-secondary"
                    href={`/clients/${clientId}/reports/${r.report.id}/view`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Review draft ↗
                  </a>
                )}
                {r.report?.digest &&
                  ["READY", "APPROVED"].includes(r.status) && (
                    <div className="mt-3 space-y-3">
                      <p className="text-sm">
                        Send to: {r.settings.recipients.join(", ")}
                      </p>
                      <label className="flex gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={reviewed[r.id] === r.report.digest}
                          onChange={(e) =>
                            setReviewed((v) => ({
                              ...v,
                              [r.id]: e.target.checked ? r.report!.digest! : "",
                            }))
                          }
                        />
                        I reviewed the draft and recipients.
                      </label>
                      <button
                        disabled={busy || reviewed[r.id] !== r.report.digest}
                        className="nre-report-action-primary"
                        onClick={() =>
                          void action({
                            action: "sendReviewed",
                            runId: r.id,
                            digest: r.report!.digest,
                            reviewed: true,
                          })
                        }
                      >
                        Send to client
                      </button>
                    </div>
                  )}
              </div>
            ))}
          </div>
        </article>
      ))}
    </section>
  );
}
