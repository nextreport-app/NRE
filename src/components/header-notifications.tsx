"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { HeaderPopover } from "./header-popover";
import type { HeaderNotification } from "@/lib/header-notifications";
type Feed = {
  items: HeaderNotification[];
  total: number;
  staleAccounts: number;
};
export function HeaderNotifications() {
  const [feed, setFeed] = useState<Feed | null>(null),
    [error, setError] = useState(false),
    [loading, setLoading] = useState(true),
    [revision, setRevision] = useState(0),
    [limit, setLimit] = useState(20);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/notifications?limit=${limit}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error("Unavailable");
        const data = await response.json();
        if (
          !Array.isArray(data.items) ||
          !Number.isSafeInteger(data.total) ||
          data.total < 0
        )
          throw Error("Invalid updates");
        if (!controller.signal.aborted) {
          setFeed(data);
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
  }, [revision, limit]);
  const total = !error && feed ? feed.total : 0;
  const refresh = () => {
    setLoading(true);
    setRevision((v) => v + 1);
  };
  return (
    <HeaderPopover
      id="header-notifications"
      label={
        total ? `Notifications: ${total} items need attention` : "Notifications"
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
          {total > 0 && (
            <span className="nre-header-count" aria-hidden="true">
              {total > 99 ? "99+" : total}
            </span>
          )}
        </>
      }
    >
      <section aria-label="Account notifications">
        <h2 className="nre-header-panel-title">Notifications</h2>
        <p className="nre-header-panel-caption">Critical alerts and actions</p>
        <div aria-live="polite">
          {loading ? (
            <p className="nre-header-panel-message">Loading updates…</p>
          ) : error ? (
            <div className="nre-header-panel-message">
              <p>Could not load notifications.</p>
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
              No current alerts or report actions.
            </p>
          ) : (
            <ul className="nre-header-alert-list">
              {feed!.items.map((item) => (
                <li key={item.id}>
                  <Link href={item.href} className="nre-header-alert-item">
                    <span
                      className={`nre-header-alert-dot nre-alert-${item.severity}`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <strong className="block">{item.account}</strong>
                      <span className="block">{item.title}</span>
                      <small className="block">{item.detail}</small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        {!loading && !error && !!feed?.staleAccounts && (
          <Link
            href="/performance/meta-ads"
            className="nre-header-panel-message block"
          >
            {feed.staleAccounts} accounts need a fresh monitoring check.
          </Link>
        )}
        {!loading &&
          !error &&
          feed &&
          feed.total > feed.items.length &&
          limit < 2000 && (
            <button
              type="button"
              className="nre-header-menu-item"
              onClick={() => {
                setLoading(true);
                setLimit((n) => Math.min(2000, n + 20));
              }}
            >
              Show more
            </button>
          )}
        {!loading && !error && feed && feed.total > feed.items.length && (
          <p className="nre-header-panel-caption">
            Showing {feed.items.length} of {feed.total} items needing attention.
          </p>
        )}
      </section>
    </HeaderPopover>
  );
}
