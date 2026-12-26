"use client";
import { ReportDraftDrive } from "./report-draft-drive";
import { cadenceLabel } from "@/lib/report-schedules/cadence";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { InboxItem, InboxView } from "@/lib/report-schedules/inbox";
import { fetchWithTimeout, requestErrorMessage } from "@/lib/browser-request";
const button =
  "rounded-lg border border-dash-border px-3 py-2 text-sm disabled:opacity-50";
const views: { key: InboxView; label: string }[] = [
  { key: "todo", label: "All active" },
  { key: "ready", label: "Awaiting review" },
  { key: "approved", label: "Ready to send" },
  { key: "working", label: "In progress" },
  { key: "attention", label: "Needs attention" },
  { key: "history", label: "Sent & skipped" },
];
interface View {
  items: InboxItem[];
  counts: Record<InboxView, number>;
  total: number;
  page: number;
  pages: number;
  health: { configured: boolean; healthy: boolean; lastTickAt: string | null };
}
const labels: Record<string, string> = {
  READY: "Awaiting review",
  APPROVED: "Ready to send",
  PENDING: "Queued",
  PREPARING: "Preparing",
  GENERATING: "Generating",
  SENDING: "Delivery pending",
  SENT: "Email accepted",
  FAILED: "Preparation failed",
  REVIEW: "Verify delivery",
  SKIPPED: "Skipped",
};
export function ReportInbox({
  embedded = false,
  initialView = "todo",
  initialQuery = "",
  initialPage = 1,
  clientId,
  scheduleId,
}: {
  embedded?: boolean;
  initialView?: InboxView;
  initialQuery?: string;
  initialPage?: number;
  clientId?: string;
  scheduleId?: string;
} = {}) {
  const [data, setData] = useState<View | null>(null),
    [view, setView] = useState<InboxView>(initialView),
    [search, setSearch] = useState(initialQuery),
    [query, setQuery] = useState(initialQuery),
    [page, setPage] = useState(initialPage),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState<string | null>(null),
    [loading, setLoading] = useState(false),
    [reviewed, setReviewed] = useState<Record<string, string>>({});
  const inboxHref = `/reports?${new URLSearchParams({ tab: "scheduled", ...(clientId ? { client: clientId } : {}), ...(scheduleId ? { schedule: scheduleId } : {}), ...(view !== "todo" ? { view } : {}), ...(query ? { q: query } : {}), ...(page > 1 ? { page: String(page) } : {}) })}`;
  useEffect(() => {
    if (embedded && window.location.pathname === "/reports")
      window.history.replaceState(window.history.state, "", inboxHref);
  }, [embedded, inboxHref]);
  const requestVersion = useRef(0);
  const requestController = useRef<AbortController | null>(null);
  const readPending = useRef(false);
  const invalidateRequests = useCallback(() => {
    requestVersion.current++;
    requestController.current?.abort();
  }, []);
  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    readPending.current = true;
    setLoading(true);
    try {
      const response = await fetchWithTimeout(
        `/api/report-inbox?${new URLSearchParams({ view, q: query, page: String(page), ...(clientId ? { client: clientId } : {}), ...(scheduleId ? { schedule: scheduleId } : {}) })}`,
        { cache: "no-store", signal: controller.signal },
      );
      const result = await response.json();
      if (!response.ok)
        throw Error(result.error ?? "Scheduled drafts could not load.");
      if (version === requestVersion.current) {
        setData(result);
        if (
          Number.isSafeInteger(result.page) &&
          result.page > 0 &&
          result.page !== page
        )
          setPage(result.page);
        setError("");
      }
    } catch (error) {
      if (version === requestVersion.current)
        throw new Error(requestErrorMessage(error, "Scheduled drafts could not load. Check your connection and retry."));
    } finally {
      if (version === requestVersion.current) {
        readPending.current = false;
        setLoading(false);
      }
    }
  }, [view, query, page, clientId, scheduleId]);
  useEffect(() => {
    let active = true;
    const refresh = () =>
      void load().catch((e) => {
        if (active) setError(e.message);
      });
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      invalidateRequests();
      window.removeEventListener("focus", refresh);
    };
  }, [load, invalidateRequests]);
  const pending = data?.items.some((r) =>
    ["PENDING", "PREPARING", "GENERATING", "SENDING"].includes(r.status),
  );
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && !readPending.current)
        void load().catch(() =>
          setError("Reload to check the latest draft status."),
        );
    }, 10000);
    return () => clearInterval(timer);
  }, [load, pending]);
  async function action(
    item: InboxItem,
    kind: "approve" | "sendReviewed" | "send" | "skip",
  ) {
    if (busy) return;
    setBusy(item.id);
    setError("");
    setNotice("");
    try {
      const response = await fetchWithTimeout(
        `/api/clients/${encodeURIComponent(item.clientId)}/report-schedules`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: kind,
            runId: item.id,
            ...(["approve", "sendReviewed"].includes(kind)
              ? { digest: item.report?.digest, reviewed: true }
              : {}),
          }),
        },
      );
      const result = await response.json();
      if (!response.ok) throw Error(result.error ?? "Report update failed.");
      setReviewed((previous) => ({ ...previous, [item.id]: "" }));
      setNotice(
        kind === "approve"
          ? "Approved. Nothing has been emailed. Send when you are ready."
          : kind === "skip"
            ? "Draft skipped."
            : result.pending || !result.ok
              ? "Delivery is pending. Its status will update here."
              : "Email accepted by the provider; inbox delivery is not confirmed.",
      );
      await load();
    } catch (e) {
      await load().catch(() => {});
      setError(requestErrorMessage(e, "Could not confirm the update. Check the draft status before retrying."));
    } finally {
      setBusy(null);
    }
  }
  const date = (iso: string, timezone: string) =>
    new Intl.DateTimeFormat("en", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timezone,
    }).format(new Date(iso));
  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl text-dash-ink nre-report-inbox">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {embedded ? (
            <h2 className="text-xl font-semibold">Scheduled report drafts</h2>
          ) : (
            <h1 className="text-2xl font-bold">Review &amp; send</h1>
          )}
          <p className="mt-2 text-sm text-dash-ink-secondary">
            Check the report and recipients, then confirm your review to enable sending.
            Completed reports stay in the Report library.
          </p>
        </div>
        <Link className={button} href="/reports?tab=automation">
          Manage schedules
        </Link>
      </div>
      <div className="nre-inbox-controls">
        <label className="nre-review-status-filter">
          <span className="text-xs font-medium text-dash-ink-secondary">
            Status
          </span>
          <select
            aria-label="Report status"
            value={view}
            disabled={!!busy}
            onChange={(e) => {
              setView(e.target.value as InboxView);
              setPage(1);
              setData(null);
              setReviewed({});
            }}
            className="min-h-11 w-full rounded-lg border border-dash-border bg-dash-bg px-3 text-sm"
          >
            {views.map((v) => (
              <option key={v.key} value={v.key}>
                {v.label}
                {data ? ` (${data.counts[v.key]})` : ""}
              </option>
            ))}
          </select>
        </label>
        <form
          className="flex min-w-0 flex-1 flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            if (query === search.trim() && page === 1) {
              void load().catch((e) => setError(e.message));
              return;
            }
            setQuery(search.trim());
            setPage(1);
            setData(null);
            setReviewed({});
          }}
        >
          <label className="min-w-0 flex-1">
            <span className="mb-1 block text-xs font-medium text-dash-ink-secondary">
              Client
            </span>
            <input
              disabled={!!busy}
              aria-label="Find client"
              placeholder="Find a client"
              maxLength={100}
              className="min-h-11 w-full min-w-0 rounded-lg border border-dash-border bg-dash-bg px-3 py-2 text-sm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <button className={button} disabled={!!busy}>
            Search
          </button>
          {query && (
            <button
              type="button"
              className={button}
              disabled={!!busy}
              onClick={() => {
                setSearch("");
                setQuery("");
                setPage(1);
                setData(null);
                setReviewed({});
              }}
            >
              Clear
            </button>
          )}
          <button
            type="button"
            className={button}
            disabled={!!busy || loading}
            onClick={() => void load().catch((e) => setError(e.message))}
          >
            Refresh
          </button>
        </form>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-amber-400">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm">
          {notice}
        </p>
      )}
      {loading && <p className="mt-4 text-sm">Loading reports…</p>}
      {!loading && data && !data.items.length && (
        <div className="mt-5 rounded-xl border border-dash-border bg-dash-card p-5">
          <h2 className="font-semibold">
            {query
              ? "No matching drafts"
              : view === "history"
                ? "No sent or skipped reports yet"
                : view === "todo"
                  ? "You’re all caught up"
                  : `No reports ${view === "ready" ? "awaiting review" : view === "approved" ? "ready to send" : view === "working" ? "in progress" : "needing attention"}`}
          </h2>
          <p className="mt-2 text-sm text-dash-ink-secondary">
            {query
              ? "Try another client name or clear the search."
              : view === "todo"
                ? "Reports prepared by your schedules will appear here for review. Set up a schedule to get started, or create a one-off report."
                : "Use All active to see current drafts, or manage your schedules."}
          </p>
          <Link
            href="/reports?tab=automation"
            className="mt-3 inline-block text-sm text-dash-accent"
          >
            Manage report schedules →
          </Link>
          {!query && view === "todo" && (
            <Link
              href="/reports?task=create"
              className="ml-4 mt-3 inline-block text-sm text-dash-accent"
            >
              Create a one-off report →
            </Link>
          )}
        </div>
      )}
      <div className="mt-4 space-y-4" role="region" aria-label="Scheduled report drafts">
        {data?.items.map((item) => (
          <article
            key={item.id}
            className="nre-scheduled-report-card min-w-0 rounded-xl border border-dash-border bg-dash-card p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="break-words font-semibold">{item.clientName}</h2>
                <p className="mt-1 break-words text-sm">
                  {item.report?.displayName ??
                    `${item.monthlyLabel ?? cadenceLabel(item.cadence)} draft`}
                </p>
              </div>
              <span
                className={`rounded-full border px-2 py-1 text-xs ${["FAILED", "REVIEW"].includes(item.status) ? "border-amber-400 text-amber-400" : item.status === "APPROVED" ? "border-emerald-400 text-emerald-400" : "border-dash-border"}`}
              >
                {labels[item.status] ?? "Needs review"}
              </span>
            </div>
            {item.period && (
              <p className="mt-2 text-xs text-dash-ink-secondary">
                Report dates: {item.period.startIso} – {item.period.endIso}
              </p>
            )}
            <p className="mt-1 text-xs text-dash-ink-secondary">
              Scheduled occurrence: {date(item.dueAt, item.timezone)} ·{" "}
              {item.timezone}
            </p>
            <p className="mt-2 break-words text-sm">
              To: {item.recipients.join(", ") || "Unavailable"}
            </p>
            {(item.error || item.settingsError) && (
              <p className="mt-2 break-words text-sm text-amber-400">
                {item.settingsError ?? item.error}
              </p>
            )}
            {item.status === "REVIEW" && (
              <p className="mt-2 text-xs text-dash-ink-secondary">
                Provider acceptance is uncertain. Verify delivery with support
                before preparing or sending another copy.
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-3 text-sm">
              {item.report?.status === "COMPLETE" && (
                <>
                  <a
                    className="nre-report-action-primary"
                    href={`/clients/${item.clientId}/reports/${item.report.id}/view?back=${encodeURIComponent(inboxHref)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Review draft{" "}
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      aria-hidden="true"
                    >
                      <path d="M14 3h7v7M21 3 10 14M10 3H3v18h18v-7" />
                    </svg>
                  </a>
                  {!item.monthlyLabel && <a
                    className="nre-report-action-secondary"
                    href={`/clients/${item.clientId}/reports/${item.report.id}/copy?from=scheduled&back=${encodeURIComponent(inboxHref)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Edit draft
                  </a>}
                  <a
                    className="nre-report-action-secondary"
                    href={`/api/reports/${item.report.id}/download`}
                  >
                    Download PPTX
                  </a>
                </>
              )}
              {item.report?.shareToken && (
                <a
                  href={`/r/${item.report.shareToken}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Browser report
                </a>
              )}
              {item.report?.slidesUrl && (
                <a
                  href={item.report.slidesUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Google Slides
                </a>
              )}
              <Link
                href={`/reports?tab=automation&client=${encodeURIComponent(item.clientId)}`}
              >
                Manage schedule →
              </Link>
            </div>
            {item.canApprove && item.report?.digest && (
              <div className="mt-4 border-t border-dash-border pt-3">
                <label className="flex min-h-11 items-center gap-3 rounded-lg border border-dash-border bg-dash-bg p-3 text-sm font-medium">
                  <input
                    className="h-5 w-5 shrink-0"
                    type="checkbox"
                    disabled={!!busy}
                    checked={reviewed[item.id] === item.report.digest}
                    onChange={(e) =>
                      setReviewed({
                        ...reviewed,
                        [item.id]: e.target.checked ? item.report!.digest! : "",
                      })
                    }
                  />
                  I reviewed this report and its recipients.
                </label>
                <button
                  className={`${button} mt-3 nre-report-action-primary`}
                  disabled={!!busy || reviewed[item.id] !== item.report.digest}
                  onClick={() => void action(item, item.monthlyLabel ? "approve" : "sendReviewed")}
                >
                  {item.monthlyLabel ? "Approve draft" : "Send report"}
                </button>
                {!item.monthlyLabel && <details className="mt-3">
                  <summary className="cursor-pointer text-xs text-dash-ink-secondary">
                    Add Google Slides before sending (optional)
                  </summary>
                  <button
                    type="button"
                    className={`${button} mt-2`}
                    disabled={
                      !!busy || reviewed[item.id] !== item.report.digest
                    }
                    onClick={() => void action(item, "approve")}
                  >
                    Approve for Google Slides
                  </button>
                </details>}
              </div>
            )}
            {item.canSend && (
              <div className="mt-4 border-t border-dash-border pt-3">
                <p className="text-xs text-dash-ink-secondary">
                  Email includes a separate link to this saved version and its PowerPoint
                  {item.report?.slidesUrl ? ", plus Google Slides" : ""}.
                </p>
                {item.report && !item.report.slidesUrl && (
                  <ReportDraftDrive reportId={item.report.id} onSaved={load} />
                )}
                <button
                  className={`${button} mt-3 nre-report-action-primary`}
                  disabled={!!busy}
                  onClick={() => void action(item, "send")}
                >
                  Send approved report
                </button>
              </div>
            )}
            {item.canCheckDelivery && (
              <button
                className={`${button} mt-3`}
                disabled={!!busy}
                onClick={() => void action(item, "send")}
              >
                Check / retry same delivery
              </button>
            )}
            {item.canSkip && (
              <button
                className="mt-3 block text-xs text-dash-ink-secondary underline disabled:opacity-50"
                disabled={!!busy}
                onClick={() => void action(item, "skip")}
              >
                Skip draft
              </button>
            )}
            {item.deliveredAt && (
              <p className="mt-2 text-xs text-dash-ink-secondary">
                Email accepted: {date(item.deliveredAt, item.timezone)}. Inbox
                receipt is not confirmed.
              </p>
            )}
          </article>
        ))}
      </div>
      {data && data.pages > 1 && (
        <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
          <button
            className={button}
            disabled={!!busy || loading || data.page <= 1}
            onClick={() => {
              setPage(data.page - 1);
              setReviewed({});
            }}
          >
            Previous
          </button>
          <span>
            Page {data.page} of {data.pages} · {data.total} report
            {data.total === 1 ? "" : "s"} · Oldest first
          </span>
          <button
            className={button}
            disabled={!!busy || loading || data.page >= data.pages}
            onClick={() => {
              setPage(data.page + 1);
              setReviewed({});
            }}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
