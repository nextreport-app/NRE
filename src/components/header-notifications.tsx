"use client";
import Link from "next/link";
import { useEffect, useState, useRef } from "react";
import { HeaderPopover } from "./header-popover";
import type { HeaderNotification } from "@/lib/header-notifications";
type Feed = {
  items: HeaderNotification[];
  total: number;
  staleAccounts: number;
};
export function HeaderNotifications() {
  const lastLoaded = useRef(0);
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
          lastLoaded.current = Date.now();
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
  useEffect(() => {
    const refresh = () => {
      if (Date.now() - lastLoaded.current >= 30000) setRevision((v) => v + 1);
    };
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const total = feed ? feed.total : 0;
  const refresh = () => {
    if (!feed) setLoading(true);
    setRevision((v) => v + 1);
  };
  return (
    <HeaderPopover
      id="header-notifications"
      label={
        total ? `Notifications: ${total} items need attention` : "Notifications"
      }
      className="nre-header-notifications"
      onOpen={() => {
        if (Date.now() - lastLoaded.current >= 30000) refresh();
      }}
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
          {loading && !feed ? (
            <p className="nre-header-panel-message">Loading updates…</p>
          ) : error && !feed ? (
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
              {Array.from(
                new Set(
                  feed!.items.map((item) => item.accountId ?? item.account),
                ),
              ).map((key) => {
                const items = feed!.items.filter(
                  (item) => (item.accountId ?? item.account) === key,
                );
                const categories = new Map<string, HeaderNotification>();
                for (const item of items) {
                  const type = item.id.startsWith("budget:")
                    ? "Budget alert"
                    : item.id.startsWith("performance:")
                      ? "Performance alert"
                      : item.id.startsWith("investigation:")
                        ? "Review your changes"
                        : "Report action";
                  if (!categories.has(type)) categories.set(type, item);
                }
                return (
                  <li key={key} className="nre-header-account-alert">
                    <strong>{items[0].account}</strong>
                    <div>
                      {Array.from(categories).map(([label, item]) => (
                        <Link
                          key={label}
                          href={item.href}
                          onClick={(event) => {
                            if (item.id.startsWith("investigation:") && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                              event.preventDefault();
                              window.location.assign(item.href);
                            }
                          }}
                          className="nre-header-alert-chip"
                        >
                          <span
                            className={`nre-header-alert-dot nre-alert-${item.severity}`}
                            aria-hidden="true"
                          />
                          {label}
                        </Link>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {error && feed && (
          <p className="nre-header-panel-caption" role="status">
            Could not refresh. Showing the last loaded alerts.
          </p>
        )}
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
