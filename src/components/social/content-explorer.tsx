"use client";
/* eslint-disable @next/next/no-img-element -- Owned Meta CDN thumbnails are displayed directly without server image optimization. */
import { PerformanceUpdateControl } from "../performance-update-control";
import { SocialContentBrief } from "./content-brief";
import { socialFetch, useSocialCacheScope } from "./session-cache";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import {
  interactionRate,
  type SocialContent,
  type SocialContentPage,
  type SocialMode,
  type SocialPlatform,
} from "@/lib/social/model";
import { number, socialButton, socialInput, SocialSectionIcon } from "./shared";
type Query = {
  platform: SocialPlatform;
  days: 7 | 30;
  start?: string;
  end?: string;
};
export function SocialContentExplorer({
  propertyId,
  query,
  mode,
  revision,
  onStatus,
}: {
  propertyId: string;
  query: Query;
  mode: SocialMode;
  revision: number;
  onStatus?: (state: {
    busy: boolean;
    checkedAt?: string;
    error?: string;
  }) => void;
}) {
  const owner = useSocialCacheScope();
  const [draftFormat, setDraftFormat] = useState("all"),
    [draftSort, setDraftSort] = useState("interactions"),
    [checkedAt, setCheckedAt] = useState<string>(),
    [attempt, setAttempt] = useState(0),
    [format, setFormat] = useState("all"),
    [sort, setSort] = useState("interactions"),
    [items, setItems] = useState<SocialContent[]>([]),
    [next, setNext] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [accessDenied, setAccessDenied] = useState(false),
    [partial, setPartial] = useState(false),
    [loadedKey, setLoadedKey] = useState("");
  const state = useRef({
      active: true,
      sequence: 0,
      controller: null as AbortController | null,
    }),
    key = JSON.stringify({ ...query, stories: format === "stories" }),
    dataKey = JSON.stringify([propertyId, key, revision, attempt]);
  const load = useCallback(
    async (cursor?: string) => {
      const current = state.current,
        sequence = ++current.sequence;
      current.controller?.abort();
      const controller = new AbortController();
      current.controller = controller;
      setBusy(true);
      setError("");
      setAccessDenied(false);
      try {
        const response = await socialFetch(
            owner,
            `/api/social/properties/${encodeURIComponent(propertyId)}/content`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...JSON.parse(key),
                ...(cursor ? { cursor } : {}),
                force: revision > 0 || attempt > 0,
              }),
              signal: controller.signal,
            },
          ),
          data = await response.json();
        if (!response.ok) {
          if (current.active && sequence === current.sequence)
            setAccessDenied(response.status === 401 || response.status === 403);
          throw Error(data.error ?? "Content could not load.");
        }
        if (
          !Array.isArray(data.items) ||
          data.items.some(
            (item: SocialContent) => item.platform !== query.platform,
          )
        )
          throw Error("Content changed. Reload this section.");
        if (current.active && sequence === current.sequence) {
          const page = data as SocialContentPage;
          setItems((previous) =>
            cursor
              ? [
                  ...new Map(
                    [...previous, ...page.items].map((item) => [item.id, item]),
                  ).values(),
                ]
              : page.items,
          );
          setCheckedAt(page.fetchedAt);
          setNext(page.next);
          setPartial(page.partial);
          setLoadedKey(dataKey);
        }
      } catch (error) {
        if (current.active && sequence === current.sequence)
          setError(
            error instanceof Error ? error.message : "Content could not load.",
          );
      } finally {
        if (current.active && sequence === current.sequence) setBusy(false);
      }
    },
    [owner, propertyId, key, dataKey, query.platform, revision, attempt],
  );
  useEffect(() => {
    const current = state.current;
    current.active = true;
    const timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      {
        current.active = false;
        current.sequence++;
        current.controller?.abort();
      }
    };
  }, [load]);
  const reportStatus = useEffectEvent(
    (value: { busy: boolean; checkedAt?: string; error?: string }) =>
      onStatus?.(value),
  );
  useEffect(() => {
    reportStatus({
      busy: busy || (loadedKey !== dataKey && !error),
      checkedAt: loadedKey === dataKey ? checkedAt : undefined,
      error: error || undefined,
    });
  }, [busy, loadedKey, dataKey, checkedAt, error]);
  const scopedItems = loadedKey === dataKey ? items : [];
  const sortOptions = [
    ["interactions", "Most interactions"],
    ["reach", "Most reached"],
    ["views", "Most viewed"],
    ["shares", "Most shared"],
    ["saves", "Most saved"],
    ["linkClicks", "Most link clicks"],
    ["follows", "Most follows"],
    ["newest", "Newest"],
  ].filter(
    ([key]) =>
      key === "newest" ||
      scopedItems.some(
        (item) => item.metrics[key as keyof SocialContent["metrics"]] != null,
      ),
  );
  const effectiveSort = sortOptions.some(([key]) => key === sort)
    ? sort
    : "newest";
  const rankedValue = (item: SocialContent) =>
    effectiveSort === "newest"
      ? Date.parse(item.publishedAt)
      : item.metrics[effectiveSort as keyof SocialContent["metrics"]];
  const shown = (
    format === "all"
      ? [...scopedItems]
      : scopedItems.filter((item) =>
          format === "posts"
            ? ["IMAGE", "CAROUSEL", "TEXT", "OTHER"].includes(item.format)
            : item.format ===
              (
                { reels: "REEL", videos: "VIDEO", stories: "STORY" } as Record<
                  string,
                  string
                >
              )[format],
        )
  ).sort((a, b) => {
    return (
      (rankedValue(b) ?? -1) - (rankedValue(a) ?? -1) ||
      Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
    );
  });
  return (
    <div id="social-content">
        <SocialContentBrief
          key={`${propertyId}:${query.platform}`}
          propertyId={propertyId}
          platform={query.platform}
          items={shown.slice(0, 100)}
          journalItems={scopedItems}
          evidenceAvailable={mode === "all" && format !== "stories"}
          hasMore={!!next && shown.length < 100}
          partial={partial}
          loading={loadedKey !== dataKey && !error}
          loadFailed={!!error && loadedKey !== dataKey}
        />
      <section
        className="nre-social-section rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5"
        id="content-explorer"
        aria-label="Social content explorer"
      >
        <div className="flex items-center gap-3">
          <SocialSectionIcon kind="content" />
          <div>
            <h2 className="text-xl font-bold">Content explorer</h2>
            <p className="mt-1 text-sm text-dash-ink-secondary">
              See which posts earn attention and action.
            </p>
          </div>
        </div>
        <div
          role="group"
          aria-label="Content format"
          className="mt-4 flex flex-wrap gap-2"
        >
          {["all", "posts", "reels", "videos", "stories"].map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={draftFormat === value}
              className={`${socialButton} nre-social-filter ${draftFormat === value ? "nre-social-filter-selected" : ""}`}
              onClick={() => setDraftFormat(value)}
            >
              {value === "all"
                ? "All content"
                : value[0].toUpperCase() + value.slice(1)}
            </button>
          ))}
        </div>
        <div className="mt-3">
          <PerformanceUpdateControl
            busy={busy}
            dirty={draftFormat !== format || draftSort !== sort}
            checkedAt={checkedAt}
            valid={loadedKey === dataKey && !error}
            onClick={() => {
              setFormat(draftFormat);
              setSort(draftSort);
              setAttempt((v) => v + 1);
            }}
          />
        </div>
        <p className="mt-3 text-sm text-dash-ink-secondary">
          {format === "stories"
            ? "Active stories available now. Story history is not backfilled."
            : "Published in the selected dates · metrics are lifetime totals at last refresh."}
        </p>
        {mode !== "all" ? (
          <p className="mt-4 rounded-lg border border-dash-border p-3 text-sm">
            Post metrics are combined totals. Switch to All activity to compare
            posts.
          </p>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
              <p className="text-sm text-dash-ink-secondary">
                Showing {shown.length} of {scopedItems.length} loaded items
                {partial ? " · Some metrics unavailable" : ""}
              </p>
              <label className="text-sm">
                Sort loaded content
                <select
                  className={socialInput}
                  value={
                    sortOptions.some(([key]) => key === draftSort)
                      ? draftSort
                      : "newest"
                  }
                  onChange={(event) => setDraftSort(event.target.value)}
                >
                  {sortOptions.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
              {shown.map((item, index) => (
                <ContentCard
                  key={item.id}
                  item={item}
                  highlight={
                    index === 0 &&
                    effectiveSort !== "newest" &&
                    (rankedValue(item) ?? 0) > 0
                      ? `${sortOptions.find(([key]) => key === effectiveSort)?.[1]} · loaded posts`
                      : undefined
                  }
                />
              ))}
            </div>
            {!busy && !shown.length && !error && (
              <div className="mt-4 rounded-xl border border-dash-border bg-dash-bg p-4 text-sm">
                <p role="status">
                  {format === "all" ? "No posts found for these dates." : "No matching posts in this view."}
                  {next ? " Load more to look further back." : " Try a different format or date range."}
                </p>
                {format !== "all" && (
                  <button type="button" className={`${socialButton} mt-3`}
                    onClick={() => { setDraftFormat("all"); setFormat("all"); }}>
                    Show all content
                  </button>
                )}
              </div>
            )}
            {busy && (
              <p role="status" className="mt-4 text-sm">
                Loading content and available insights…
              </p>
            )}
            {error && (
              <div role="alert" className="mt-4 text-sm text-red-500">
                {error}{" "}
                {accessDenied ? (
                  <a
                    className={socialButton}
                    href="/api/social/meta/connect"
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Opens in a new tab"
                  >
                    Reconnect Facebook &amp; Instagram
                  </a>
                ) : (
                  <button
                    type="button"
                    className={socialButton}
                    disabled={busy}
                    onClick={() => void load()}
                  >
                    {busy ? "Retrying…" : "Retry content"}
                  </button>
                )}
              </div>
            )}
            {loadedKey === dataKey && next && (
              <button
                type="button"
                className={`${socialButton} mt-4`}
                disabled={busy}
                onClick={() => void load(next)}
              >
                Load more content
              </button>
            )}
          </>
        )}
      </section>
    </div>
  );
}
function ContentCard({
  item,
  highlight,
}: {
  item: SocialContent;
  highlight?: string;
}) {
  const rate = interactionRate(item),
    metrics = [
      ["Interactions", item.metrics.interactions],
      ["Views", item.metrics.views],
      [item.platform === "facebook" ? "Viewers" : "Reach", item.metrics.reach],
      [
        item.platform === "facebook" ? "Reactions" : "Likes",
        item.metrics.likes,
      ],
      ["Comments", item.metrics.comments],
      ...(item.platform === "instagram" && item.format === "STORY"
        ? [["Replies", item.metrics.replies ?? null] as const]
        : []),
      ["Shares", item.metrics.shares],
      ["Saves", item.metrics.saves],
      ["Link clicks", item.metrics.linkClicks],
      ["Follows from this post", item.metrics.follows],
      ["Profile visits", item.metrics.profileVisits],
      ...(item.metrics.linkClicks == null
        ? [["Post clicks (all types)", item.metrics.clicks] as const]
        : []),
    ].filter(([, value]) => value != null) as readonly (readonly [
      string,
      number,
    ])[];
  return (
    <article
      className={`nre-social-post rounded-xl border border-dash-border bg-dash-bg p-3 sm:p-4 ${highlight ? "nre-social-post-highlight" : ""}`}
    >
      {highlight && (
        <p className="nre-social-post-rank mb-3 text-xs font-semibold">
          ★ {highlight}
        </p>
      )}
      <div className="flex items-start gap-3">
        {item.thumbnail ? (
          <img
            src={item.thumbnail}
            alt="Content thumbnail"
            width={88}
            height={88}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-[88px] w-[88px] shrink-0 rounded-lg border border-dash-border object-contain bg-dash-card"
          />
        ) : (
          <div className="nre-social-icon flex h-20 w-20 shrink-0 items-center justify-center rounded-lg text-xs">
            {item.format.toLowerCase()}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-dash-ink-secondary">
            {item.format.toLowerCase()} ·{" "}
            {new Intl.DateTimeFormat("en-GB", {
              dateStyle: "medium",
              timeZone: "America/Los_Angeles",
            }).format(new Date(item.publishedAt))}
          </p>
          <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-sm font-medium">
            {item.caption || "No caption available"}
          </p>
          {item.permalink && (
            <a
              href={item.permalink}
              target="_blank"
              rel="noopener noreferrer"
              className="nre-social-action mt-2 inline-flex min-h-8 items-center text-sm font-semibold"
            >
              View content ↗
            </a>
          )}
        </div>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-medium">Full caption</summary>
        <p className="mt-2 whitespace-pre-wrap break-words text-dash-ink-secondary">
          {item.caption || "No caption available"}
        </p>
      </details>
      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {metrics.map(([label, value]) => (
          <div
            key={label}
            className="min-w-0 rounded-lg border border-dash-border bg-dash-card p-3"
          >
            <dt className="text-xs text-dash-ink-secondary">{label}</dt>
            <dd className="mt-1 break-words text-lg font-semibold tabular-nums">
              {number(value)}
            </dd>
          </div>
        ))}
      </dl>
      {rate !== null && (
        <p
          className="mt-3 text-sm text-dash-ink-secondary"
          title="Interactions divided by reported reach/viewers; one person can take multiple actions."
        >
          Interaction rate: <strong>{number(rate)}%</strong>
        </p>
      )}
    </article>
  );
}
