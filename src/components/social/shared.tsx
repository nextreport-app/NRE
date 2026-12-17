"use client";
import {
  socialFetch,
  useSocialCacheScope,
  readSocialCache,
  socialRequestKey,
} from "./session-cache";
import { useEffect, useState } from "react";
import { socialChange, type SocialPeriod } from "@/lib/social/model";
export const socialButton =
  "nre-social-action inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50";
export const socialPrimary =
  "nre-social-primary inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50";
export const socialInput =
  "mt-2 w-full rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm";
export const number = (value: number | null | undefined) =>
  value == null
    ? "—"
    : new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(
        value,
      );
export const date = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${value}T12:00:00Z`));
export const range = (period: SocialPeriod) =>
  `${date(period.start)} – ${date(period.end)}`;
export function SocialChangeBadge({
  current,
  previous,
}: {
  current: number | null | undefined;
  previous: number | null | undefined;
}) {
  const valid =
    current != null &&
    previous != null &&
    Number.isFinite(current) &&
    Number.isFinite(previous);
  const delta = valid ? current! - previous! : 0;
  const direction =
    !valid || delta === 0 ? "neutral" : delta > 0 ? "positive" : "negative";
  const change = socialChange(current, previous);
  const signed = `${delta > 0 ? "+" : "−"}${number(Math.abs(delta))}`;
  const percent =
    change.label === "0%" && delta !== 0
      ? `${delta > 0 ? "+" : "−"}<0.1%`
      : change.label;
  const label = !valid
    ? "No comparison"
    : delta === 0
      ? "No change"
      : previous === 0
        ? `${signed} · previously 0`
        : `${signed} (${percent})`;
  return (
    <span
      className={`nre-social-change nre-social-change-${direction} inline-flex max-w-full flex-wrap items-center gap-1 rounded-full border px-2 py-1 text-sm font-semibold tabular-nums`}
    >
      {direction !== "neutral" && (
        <span aria-hidden="true">{direction === "positive" ? "↑" : "↓"}</span>
      )}
      <span>{label}</span>
    </span>
  );
}

export function SocialSectionIcon({
  kind,
}: {
  kind: "overview" | "content" | "ideas" | "audience";
}) {
  return (
    <span
      className="nre-social-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
      aria-hidden="true"
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {kind === "overview" ? (
          <>
            <path d="M4 20V4m0 16h17M9 16v-5m5 5V7m5 9v-4" />
          </>
        ) : kind === "content" ? (
          <>
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="m3 17 5-5 4 4 4-6 5 7" />
            <circle cx="8" cy="8" r="1" />
          </>
        ) : kind === "audience" ? (
          <>
            <circle cx="9" cy="8" r="3" />
            <path d="M3 21v-3a6 6 0 0 1 12 0v3m2-16a3 3 0 0 1 0 6m2 10v-3a6 6 0 0 0-2-4" />
          </>
        ) : (
          <>
            <path d="M9 18h6m-5 3h4M8 14a6 6 0 1 1 8 0l-1 2H9z" />
          </>
        )}
      </svg>
    </span>
  );
}
export function useSocialData<T>(
  url: string,
  body: Record<string, unknown>,
  revision = 0,
) {
  const owner = useSocialCacheScope();
  const cached = readSocialCache<T>(
    owner,
    socialRequestKey(url, { body: JSON.stringify(body) }),
  );
  const key = JSON.stringify(body),
    [state, setState] = useState<{
      key: string;
      data: T | null;
      error: string;
      busy: boolean;
    }>({ key, data: cached ?? null, error: "", busy: !cached });
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function load() {
      const saved = revision > 0 ? undefined : readSocialCache<T>(
        owner,
        socialRequestKey(url, { body: key }),
      );
      if (saved) {
        setState({ key, data: saved, error: "", busy: false });
        return;
      }
      setState((previous) => ({
        key,
        data: previous.key === key ? previous.data : null,
        error: "",
        busy: true,
      }));
      try {
        const response = await socialFetch(owner, url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...JSON.parse(key),
              ...("force" in JSON.parse(key) ? { force: revision > 0 } : {}),
            }),
            signal: controller.signal,
          }),
          data = await response.json();
        if (!response.ok)
          throw Error(data.error ?? "Social data could not load.");
        if (active) setState({ key, data, error: "", busy: false });
      } catch (error) {
        if (active)
          setState({
            key,
            data: null,
            error:
              error instanceof Error
                ? error.message
                : "Social data could not load.",
            busy: false,
          });
      }
    }
    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [owner, url, key, revision]);
  return state.key === key ? state : { key, data: null, error: "", busy: true };
}

export function SocialMetricIcon({ kind }: { kind: string }) {
  return (
    <span className="nre-social-metric-icon" aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {kind === "Discovery" ? (
          <>
            <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
          </>
        ) : kind === "Actions" ? (
          <>
            <path d="m5 3 14 8-6 2-2 6-6-16Z" />
            <path d="m14 15 5 5" />
          </>
        ) : kind === "Audience" ? (
          <>
            <circle cx="9" cy="8" r="3" />
            <path d="M3 21v-3a6 6 0 0 1 12 0v3m4-14v6m-3-3h6" />
          </>
        ) : (
          <path d="M20 5c-3-3-6 0-8 2-2-2-5-5-8-2-5 5 2 10 8 15 6-5 13-10 8-15Z" />
        )}
      </svg>
    </span>
  );
}
