"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

export const CONNECTIONS_CHANGED = "nextreport:connections-changed";
export function announceConnectionChange() {
  window.dispatchEvent(new Event("nextreport:connection-saved"));
}
/** Stateful screens may consume this update without replacing their React tree. */
export function refreshAfterConnection(refreshRoute: () => void) {
  const event = new Event(CONNECTIONS_CHANGED, { cancelable: true });
  if (window.dispatchEvent(event)) refreshRoute();
}
const completionParams = [
  "meta_ads_connected",
  "ga4_connected",
  "gsc_connected",
  "google_drive_connected",
  "google_ads_connected",
  "tiktok_ads_connected",
];

/** Refresh the originating workspace once after a connection action, never on ordinary focus. */
export function ConnectionWorkflow({ viewerId }: { viewerId: string }) {
  const router = useRouter();
  const published = useRef(false);
  useEffect(() => {
    const key = `nextreport:connections:v1:${viewerId}`;
    let last = "",
      pendingUntil = 0;
    try {
      last = localStorage.getItem(key) ?? "";
    } catch {}
    let channel: BroadcastChannel | null = null;
    const refresh = () => {
      pendingUntil = 0;
      refreshAfterConnection(() => router.refresh());
    };
    const receive = (token: unknown) => {
      if (
        typeof token !== "string" ||
        !token ||
        token.length > 128 ||
        token === last
      )
        return;
      last = token;
      refresh();
    };
    try {
      channel = new BroadcastChannel(key);
      channel.onmessage = (event) => receive(event.data);
    } catch {}
    const publish = () => {
      const token = `${Date.now()}:${Math.random().toString(36).slice(2)}`;
      last = token;
      try {
        localStorage.setItem(key, token);
      } catch {}
      try {
        channel?.postMessage(token);
      } catch {}
    };
    const storage = (event: StorageEvent) => {
      if (event.key === key) receive(event.newValue);
    };
    const focus = () => {
      try {
        const token = localStorage.getItem(key);
        if (token && token !== last) {
          receive(token);
          return;
        }
      } catch {}
      if (pendingUntil > Date.now()) refresh();
    };
    const begin = (event: MouseEvent) => {
      const anchor = (event.target as Element)?.closest?.('a[target="_blank"]');
      if (!anchor) return;
      const url = new URL((anchor as HTMLAnchorElement).href, location.href);
      if (
        url.origin !== location.origin ||
        url.pathname.startsWith("/api/social/")
      )
        return;
      if (
        /^\/api\/(meta|ga4|gsc|google-drive|google-ads|tiktok)\/connect$/.test(
          url.pathname,
        )
      )
        pendingUntil = Date.now() + 10 * 60 * 1000;
    };
    window.addEventListener("storage", storage);
    window.addEventListener("focus", focus);
    window.addEventListener("nextreport:connection-saved", publish);
    document.addEventListener("click", begin, true);
    document.addEventListener("auxclick", begin, true);
    if (
      !published.current &&
      completionParams.some(
        (param) => new URLSearchParams(location.search).get(param) === "1",
      )
    ) {
      published.current = true;
      publish();
      const url = new URL(location.href);
      completionParams.forEach((param) => url.searchParams.delete(param));
      window.history.replaceState(
        window.history.state,
        "",
        url.pathname + url.search + url.hash,
      );
    }
    return () => {
      window.removeEventListener("storage", storage);
      window.removeEventListener("focus", focus);
      window.removeEventListener("nextreport:connection-saved", publish);
      document.removeEventListener("click", begin, true);
      document.removeEventListener("auxclick", begin, true);
      channel?.close();
    };
  }, [viewerId, router]);
  return null;
}
