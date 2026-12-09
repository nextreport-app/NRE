"use client";
import { RefreshIcon } from "./refresh-icon";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MetaClientAccountSelector } from "./meta-client-account-selector";
import { cadenceLabel } from "@/lib/report-schedules/cadence";
import type { ScheduleSettings } from "@/lib/report-schedules/calendar";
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
}: {
  clientId: string;
  clientName?: string;
}) {
  const [view, setView] = useState<View | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const url = `/api/clients/${encodeURIComponent(clientId)}/report-schedules`;
  const load = useCallback(async () => {
    const r = await fetch(url, { cache: "no-store" });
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
    const refresh = () => void load().catch((e) => setError(e.message));
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [load]);
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(
      () => void load().catch(() => setError("Refresh to check draft status.")),
      8000,
    );
    return () => clearInterval(timer);
  }, [load, pending]);
  async function action(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetch(url, {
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
            ? "Schedule resumed. Each report will wait for your review and Send."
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
      setError(e instanceof Error ? e.message : "Schedule update failed.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <section id="scheduled-reports" className="space-y-5 text-dash-ink">
      <div className="nre-schedule-intro rounded-2xl border border-dash-border bg-dash-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">
              Schedules for {clientName}
            </h2>
            <p className="mt-2 text-sm text-dash-ink-secondary">
              Prepare reports automatically. You decide when to send them.
            </p>
          </div>
          <Link
            href="/reports?tab=scheduled"
            className="nre-report-action-secondary"
          >
            Review &amp; send →
          </Link>
        </div>
        <ol
          className="nre-schedule-steps"
          aria-label="How scheduled reports work"
        >
          <li>
            <span>1</span>
            <div>
              <strong>Set a schedule</strong>
              <p>Choose frequency, campaigns and metrics.</p>
            </div>
          </li>
          <li>
            <span>2</span>
            <div>
              <strong>Get a prepared draft</strong>
              <p>We notify you when it is ready.</p>
            </div>
          </li>
          <li>
            <span>3</span>
            <div>
              <strong>Review &amp; send</strong>
              <p>Check the report and confirm recipients.</p>
            </div>
          </li>
        </ol>
      </div>
      {view?.linked && !view.health.healthy && (
        <aside
          className="nre-schedule-service"
          aria-label="Schedule service status"
        >
          <div>
            <strong>
              {view.health.configured
                ? "Automatic preparation needs attention"
                : "Automatic preparation is not enabled"}
            </strong>
            <p>
              {view.health.configured
                ? "The scheduling service has not checked in recently. New or resumed automatic schedules are unavailable until it reconnects."
                : "The reporting service must be enabled before automatic schedules can run."}{" "}
              You can still prepare an existing schedule manually or create a
              one-off report.
            </p>
            {view.health.lastTickAt && (
              <p className="text-xs">
                Last service check-in:{" "}
                {new Intl.DateTimeFormat("en", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: view.timezone,
                }).format(new Date(view.health.lastTickAt))}{" "}
                · {view.timezone}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              className={button}
              onClick={() => void load().catch((e) => setError(e.message))}
            >
              Refresh status
            </button>
            <Link
              className="nre-report-action-secondary"
              href={`/clients/${clientId}/reports/new`}
            >
              Create one-off report
            </Link>
            <Link
              href="/support"
              className="inline-flex min-h-11 items-center text-sm font-medium text-dash-accent"
            >
              Get help with scheduling →
            </Link>
          </div>
        </aside>
      )}
      {!view && !error && (
        <p role="status" className="text-sm">
          Loading schedules…
        </p>
      )}
      {view && !view.linked && (
        <div className="rounded-2xl border border-dash-border bg-dash-card p-5">
          <MetaClientAccountSelector
            clientId={clientId}
            clientName={clientName}
            busy={busy}
            onLinked={load}
            onActivity={setBusy}
          />
        </div>
      )}
      {view?.linked && (
        <div className="grid gap-4 sm:grid-cols-2">
          {(["WEEKLY", "MONTHLY"] as const)
            .filter(
              (cadence) =>
                !view.schedules.some((s) => s.settings.cadence === cadence),
            )
            .map((cadence) => (
              <div
                key={cadence}
                className="rounded-2xl border border-dash-border bg-dash-card p-5"
              >
                <h3 className="font-semibold">
                  {cadence === "WEEKLY" ? "Weekly report" : "Monthly report"}
                </h3>
                <p className="mt-2 text-sm text-dash-ink-secondary">
                  {cadence === "WEEKLY"
                    ? "The last 7 days, on your chosen weekday."
                    : "Last month’s results, on your chosen day of the month."}
                </p>
                {view.health.healthy ? (
                  <Link
                    href={`/clients/${clientId}/reports/new?automate=${cadence}`}
                    className="mt-4 nre-report-action-primary"
                  >
                    Set up {cadence === "WEEKLY" ? "weekly" : "monthly"} report
                    →
                  </Link>
                ) : (
                  <p className="mt-4 text-sm text-dash-ink-secondary">
                    Available when automatic preparation is connected.
                  </p>
                )}
              </div>
            ))}
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-dash-border bg-dash-card p-4 text-sm text-dash-error"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-xl border border-dash-border bg-dash-card p-4 text-sm"
        >
          {notice}
        </p>
      )}
      {!!view?.schedules.length && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">Saved schedules</h3>
          <button
            type="button"
            className={`${button} gap-2`}
            disabled={busy}
            onClick={() => {
              setError("");
              void load().catch((e) => setError(e.message));
            }}
          >
            <RefreshIcon spinning={busy} /> Refresh schedules
          </button>
        </div>
      )}
      {view?.schedules.map((s) => (
        <div
          key={s.id}
          className="rounded-2xl border border-dash-border bg-dash-card p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold">
                {cadenceLabel(s.settings.cadence)} report{" "}
                <span className="ml-2 rounded-full border border-dash-border px-2 py-1 text-xs font-medium text-dash-ink-secondary">
                  {s.enabled ? "Active" : "Paused"}
                </span>
              </h3>
              <p className="mt-3 text-sm">
                {s.settings.cadence === "WEEKLY"
                  ? `Every ${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][s.settings.weekday]}`
                  : s.settings.cadence === "MONTHLY"
                    ? `Day ${s.settings.monthDay} of each month`
                    : cadenceLabel(s.settings.cadence)}{" "}
                at {s.settings.time}{" "}
                <span className="text-dash-ink-secondary">
                  ({s.settings.timezone})
                </span>
              </p>
              {s.enabled && (
                <p className="mt-2 text-sm text-dash-ink-secondary">
                  Next preparation:{" "}
                  {new Intl.DateTimeFormat("en", {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: s.settings.timezone,
                  }).format(new Date(s.nextRunAt))}
                </p>
              )}
              <p className="mt-2 break-words text-sm text-dash-ink-secondary">
                Recipients after approval: {s.settings.recipients.join(", ")}
              </p>
              <p className="mt-1 text-xs text-dash-ink-secondary">
                {s.settings.campaignNames.length
                  ? `${s.settings.campaignNames.length} selected campaigns`
                  : "All campaigns"}
                {s.settings.wizardOptions
                  ? " · Saved objectives and metrics"
                  : " · Default report settings"}
              </p>
              {s.settings.timezone !== view.timezone && (
                <p className="mt-2 text-sm text-dash-error">
                  This account’s time zone changed. Review and save the setup
                  again.
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {["WEEKLY", "MONTHLY"].includes(s.settings.cadence) && (
                <Link
                  href={`/clients/${clientId}/reports/new?automate=${s.settings.cadence}`}
                  className={button}
                >
                  Change setup
                </Link>
              )}
              <button
                disabled={busy || (!s.enabled && !view.health.healthy)}
                className={button}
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
              <button
                disabled={
                  busy ||
                  s.runs.some((r) =>
                    ["PENDING", "PREPARING", "GENERATING"].includes(r.status),
                  )
                }
                className={button}
                onClick={() =>
                  void action({ action: "prepare", scheduleId: s.id })
                }
              >
                Prepare draft now
              </button>
            </div>
          </div>
          <p className="mt-4 border-t border-dash-border pt-4 text-sm text-dash-ink-secondary">
            <Link
              href="/reports?tab=scheduled"
              className="font-medium text-dash-accent"
            >
              View prepared drafts and delivery history →
            </Link>
          </p>
        </div>
      ))}
    </section>
  );
}
