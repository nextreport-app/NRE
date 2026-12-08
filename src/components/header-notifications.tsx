"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { HeaderPopover } from "./header-popover";
type Counts = { ready: number; approved: number; attention: number };
export function HeaderNotifications() {
  const [counts, setCounts] = useState<Counts | null>(null),
    [error, setError] = useState(false),
    [loading, setLoading] = useState(true),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/report-inbox?view=todo&page=1", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error("Unavailable");
        const data = await response.json();
        const c = data.counts;
        if (
          !c ||
          !["ready", "approved", "attention"].every(
            (k) => Number.isSafeInteger(c[k]) && c[k] >= 0,
          )
        )
          throw Error("Invalid counts");
        if (!controller.signal.aborted) {
          setCounts(c);
          setError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);
  const total = counts ? counts.ready + counts.approved + counts.attention : 0;
  const refresh = () => {
    setLoading(true);
    setRevision((v) => v + 1);
  };
  return (
    <HeaderPopover
      id="header-notifications"
      label={
        total
          ? `Notifications: ${total} scheduled reports need action`
          : "Notifications"
      }
      className="nre-header-notifications"
      onOpen={refresh}
      trigger={
        <>
          <svg
            width="21"
            height="21"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
          </svg>
          {total > 0 && !error && (
            <span className="nre-header-count" aria-hidden="true">
              {total > 99 ? "99+" : total}
            </span>
          )}
        </>
      }
    >
      <section aria-label="Report notifications">
        <h2 className="nre-header-panel-title">Notifications</h2>
        <p className="nre-header-panel-caption">Scheduled reports</p>
        <div aria-live="polite">
          {loading ? (
            <p className="nre-header-panel-message">Loading updates…</p>
          ) : error ? (
            <div className="nre-header-panel-message">
              <p>Could not load report updates.</p>
              <button
                type="button"
                onClick={refresh}
                className="text-dash-accent underline"
              >
                Try again
              </button>
            </div>
          ) : total === 0 ? (
            <p className="nre-header-panel-message">
              No scheduled reports need action.
            </p>
          ) : (
            <ul className="nre-header-notification-list">
              {(
                [
                  ["ready", "Awaiting review"],
                  ["approved", "Ready to send"],
                  ["attention", "Needs attention"],
                ] as const
              )
                .filter(([key]) => counts![key] > 0)
                .map(([key, label]) => (
                  <li key={key}>
                    <span>{label}</span>
                    <strong>{counts![key]}</strong>
                  </li>
                ))}
            </ul>
          )}
        </div>
        <Link href="/reports?tab=scheduled" className="nre-header-menu-item">
          Open scheduled reports <span aria-hidden="true">↗</span>
        </Link>
      </section>
    </HeaderPopover>
  );
}
