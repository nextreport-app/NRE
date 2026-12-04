"use client";
/* eslint-disable @next/next/no-img-element -- Owned Meta CDN thumbnails are displayed directly without server image optimization. */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  contentScore,
  interactionRate,
  socialRecommendations,
  type SocialContent,
  type SocialContentPage,
  type SocialGoal,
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
  goal,
  revision,
}: {
  propertyId: string;
  query: Query;
  mode: SocialMode;
  goal: SocialGoal;
  revision: number;
}) {
  const [format, setFormat] = useState("all"),
    [sort, setSort] = useState("goal"),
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
    key = JSON.stringify({ ...query, stories: format === "stories" });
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
        const response = await fetch(
            `/api/social/properties/${encodeURIComponent(propertyId)}/content`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...JSON.parse(key),
                ...(cursor ? { cursor } : {}),
                force: revision > 0,
              }),
              signal: controller.signal,
            },
          ),
          data = await response.json();
        if (!response.ok) {
          if (current.active && sequence === current.sequence) setAccessDenied(response.status === 401 || response.status === 403);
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
          setNext(page.next);
          setPartial(page.partial);
          setLoadedKey(key);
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
    [propertyId, key, query.platform, revision],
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
  const scopedItems = loadedKey === key ? items : [];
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
    const value = (item: SocialContent) =>
      sort === "newest"
        ? Date.parse(item.publishedAt)
        : sort === "views"
          ? item.metrics.views
          : sort === "shares"
            ? item.metrics.shares
            : sort === "saves"
              ? item.metrics.saves
              : contentScore(item, goal);
    return (
      (value(b) ?? -1) - (value(a) ?? -1) ||
      Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
    );
  });
  const suggestions = socialRecommendations(scopedItems, goal),
    changes = scopedItems
      .filter(
        (item) =>
          item.previous &&
          Date.parse(item.observedAt) - Date.parse(item.previous.observedAt) >=
            3600000,
      )
      .flatMap((item) => {
        const field =
            goal === "enquiries"
              ? "clicks"
              : goal === "engagement"
                ? "interactions"
                : "views",
          previous = item.previous!.metrics[field],
          current = item.metrics[field];
        return current != null && previous != null && current > previous
          ? [{ item, field, delta: current - previous }]
          : [];
      })
      .slice(0, 3);
  return (
    <>
      <section
        className="nre-social-section rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5"
        aria-label="Social content explorer"
      >
        <div className="flex items-center gap-3">
          <SocialSectionIcon kind="content" />
          <div>
            <h2 className="text-xl font-bold">Content explorer</h2>
            <p className="mt-1 text-sm text-dash-ink-secondary">
              Find posts worth learning from.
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
              aria-pressed={format === value}
              className={`${socialButton} ${format === value ? "nre-social-selected" : ""}`}
              onClick={() => setFormat(value)}
            >
              {value === "all"
                ? "All content"
                : value[0].toUpperCase() + value.slice(1)}
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm text-dash-ink-secondary">
          {format === "stories"
            ? "Active stories available now. Story history is not backfilled."
            : "Content published in the selected dates. Counts below are lifetime totals observed at refresh, not engagement earned only during those dates."}
        </p>
        {mode !== "all" ? (
          <p className="mt-4 rounded-lg border border-dash-border p-3 text-sm">
            Meta does not provide a reliable organic/paid split for these
            content counters. Switch to All activity to compare content.
          </p>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
              <p className="text-sm text-dash-ink-secondary">
                {scopedItems.length} loaded{" "}
                {format === "stories" ? "stories" : "content items"}
                {partial ? " · Some metrics unavailable" : ""}
              </p>
              <label className="text-sm">
                Sort loaded content
                <select
                  className={socialInput}
                  value={sort}
                  onChange={(event) => setSort(event.target.value)}
                >
                  <option value="goal">For my goal</option>
                  <option value="newest">Newest</option>
                  <option value="views">Most viewed</option>
                  <option value="shares">Most shared</option>
                  <option value="saves">Most saved</option>
                </select>
              </label>
            </div>
            <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
              {shown.map((item) => (
                <ContentCard
                  key={item.id}
                  item={item}
                  propertyId={propertyId}
                  onTopic={(topic) =>
                    setItems((previous) =>
                      previous.map((row) =>
                        row.id === item.id ? { ...row, topic } : row,
                      ),
                    )
                  }
                />
              ))}
            </div>
            {!busy && !shown.length && !error && (
              <p className="mt-4 text-sm">
                No matching content on this part of the feed.
                {next ? " Load more to look further back." : ""}
              </p>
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
                  <a className={socialButton} href="/api/social/meta/connect">Reconnect Facebook &amp; Instagram</a>
                ) : (
                  <button type="button" className={socialButton} disabled={busy} onClick={() => void load()}>
                    {busy ? "Retrying…" : "Retry content"}
                  </button>
                )}
              </div>
            )}
            {loadedKey === key && next && (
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
      <section className="nre-social-section rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <SocialSectionIcon kind="ideas" />
          <h2 className="text-xl font-bold">What to try next</h2>
        </div>
        {mode !== "all" ? (
          <p className="mt-3 text-sm text-dash-ink-secondary">
            Content recommendations need the combined content counters. Switch
            to All activity.
          </p>
        ) : suggestions.length ? (
          <div className="mt-4 space-y-3">
            {suggestions.map((suggestion) => (
              <article
                key={suggestion.title}
                className="rounded-xl border border-dash-border bg-dash-bg p-4"
              >
                <h3 className="font-semibold">{suggestion.title}</h3>
                <p className="mt-2 text-sm">{suggestion.observation}</p>
                <p className="mt-2 text-sm text-dash-ink-secondary">
                  {suggestion.suggestion}
                </p>
              </article>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-dash-ink-secondary">
            Add themes such as “Tips”, “Offers” or “Customer stories” to your
            posts. Recommendations appear once there are at least three measured
            posts per theme with comparable formats and ages. No strong pattern
            is established yet.
          </p>
        )}
        {mode === "all" && changes.length > 0 && (
          <div className="mt-4 border-t border-dash-border pt-4">
            <h3 className="font-semibold">Activity since your last check</h3>
            <p className="mt-1 text-xs text-dash-ink-secondary">
              Observed counter increases between content refreshes, separate
              from the selected date comparison.
            </p>
            {changes.map(({ item, field, delta }) => (
              <div
                key={item.id}
                className="mt-3 rounded-lg border border-dash-border p-3"
              >
                <p className="line-clamp-2 text-sm font-medium">
                  {item.caption || `${item.format.toLowerCase()} content`}
                </p>
                <p className="mt-2 text-sm text-emerald-600">
                  +{number(delta)}{" "}
                  {field === "clicks" ? "post clicks (all types)" : field}
                </p>
                <p className="mt-1 text-xs text-dash-ink-secondary">
                  {new Date(item.previous!.observedAt).toLocaleString()} →{" "}
                  {new Date(item.observedAt).toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
function ContentCard({
  item,
  propertyId,
  onTopic,
}: {
  item: SocialContent;
  propertyId: string;
  onTopic: (topic: string) => void;
}) {
  const [topic, setTopic] = useState(item.topic),
    [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  async function save() {
    setSaving(true);
    setError("");
    try {
      const response = await fetch(
          `/api/social/properties/${encodeURIComponent(propertyId)}/topic`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              platform: item.platform,
              contentId: item.id,
              topic,
            }),
          },
        ),
        data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Theme could not save.");
      setTopic(data.topic);
      onTopic(data.topic);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Theme could not save.",
      );
    } finally {
      setSaving(false);
    }
  }
  const rate = interactionRate(item),
    metrics = [
      ["Views", item.metrics.views],
      [item.platform === "facebook" ? "Viewers" : "Reach", item.metrics.reach],
      [
        item.platform === "facebook" ? "Reactions" : "Likes",
        item.metrics.likes,
      ],
      ["Comments", item.metrics.comments],
      ["Shares", item.metrics.shares],
      ["Saves", item.metrics.saves],
      ["Post clicks (all types)", item.metrics.clicks],
    ] as const;
  return (
    <article className="rounded-xl border border-dash-border bg-dash-bg p-3 sm:p-4">
      <div className="flex items-start gap-3">
        {item.thumbnail ? (
          <img
            src={item.thumbnail}
            alt="Content thumbnail"
            width={88}
            height={88}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-[88px] w-[88px] shrink-0 rounded-lg border border-dash-border object-cover"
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
        <summary className="cursor-pointer font-medium">
          Caption & theme{item.topic ? ` · ${item.topic}` : ""}
        </summary>
        <p className="mt-2 whitespace-pre-wrap break-words text-dash-ink-secondary">
          {item.caption || "No caption available"}
        </p>
        <form
          className="mt-3 flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label className="min-w-0 flex-1 text-sm">
            Content theme
            <input
              className={socialInput}
              maxLength={64}
              placeholder="e.g. Tips, Offers, Customer stories"
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
            />
          </label>
          <button type="submit" className={socialButton} disabled={saving}>
            {saving ? "Saving…" : "Save theme"}
          </button>
        </form>
        {error && (
          <p role="alert" className="mt-2 text-sm text-red-500">
            {error}
          </p>
        )}
      </details>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-2">
        {metrics.slice(0, 4).map(([label, value]) => (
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
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-medium">
          More content metrics
        </summary>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-2">
          {metrics.slice(4).map(([label, value]) => (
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
      </details>
      <p className="mt-3 text-sm text-dash-ink-secondary">
        Interaction rate:{" "}
        <strong>{rate == null ? "Not available" : `${number(rate)}%`}</strong>
        <span className="block text-xs">
          Actions divided by reported reach/viewers; one person can take
          multiple actions.
        </span>
      </p>
      <p className="mt-2 text-xs text-dash-ink-secondary">
        Lifetime counters observed {new Date(item.observedAt).toLocaleString()}.
        Missing values are not estimated.
      </p>
    </article>
  );
}
