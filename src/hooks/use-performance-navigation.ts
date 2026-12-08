"use client";
import { useEffect, useEffectEvent, useRef, useSyncExternalStore } from "react";
import {
  readPerformancePeriod,
  type PerformancePeriod,
} from "@/lib/performance-navigation";
const event = "nextreport:performance-context";
const subscribe = (callback: () => void) => {
  window.addEventListener(event, callback);
  window.addEventListener("popstate", callback);
  return () => {
    window.removeEventListener(event, callback);
    window.removeEventListener("popstate", callback);
  };
};
export function usePerformanceSearch() {
  return useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => "",
  );
}
/** Carry valid date choices in links without changing a dashboard's data semantics. */
export function usePerformancePeriodContext(
  value: PerformancePeriod | null,
  apply: (value: PerformancePeriod) => void,
  { draft = false, clientId }: { draft?: boolean; clientId?: string } = {},
) {
  const marker = useRef<{ ready: boolean; restoring: string | null }>({
    ready: false,
    restoring: null,
  });
  const restore = useEffectEvent(apply);
  const publishInitial = useEffectEvent(() => {
    // A Meta portfolio can contain different saved windows for each account.
    // Carry its saved window only when a specific client is being viewed.
    if (
      draft &&
      value &&
      clientId &&
      new URLSearchParams(window.location.search).get("client") === clientId
    )
      publishPerformancePeriod(value);
  });
  useEffect(() => {
    const incoming = readPerformancePeriod(window.location.search);
    marker.current.ready = true;
    if (incoming) {
      marker.current.restoring = JSON.stringify(incoming);
      restore(incoming);
    } else if (!draft) {
      marker.current.restoring = JSON.stringify({ days: 7 });
      restore({ days: 7 });
    } else publishInitial();
  }, [draft]);
  useEffect(() => {
    if (draft || !marker.current.ready || !value) return;
    const serialized = JSON.stringify(value);
    if (marker.current.restoring) {
      if (marker.current.restoring !== serialized) return;
      marker.current.restoring = null;
    }
    publishPerformancePeriod(value);
  }, [value, draft]);
}

export function publishPerformancePeriod(value: PerformancePeriod) {
  const url = new URL(window.location.href);
  url.searchParams.set("period", String(value.days));
  url.searchParams.delete("start");
  url.searchParams.delete("end");
  if (value.days === "custom") {
    url.searchParams.set("start", value.start);
    url.searchParams.set("end", value.end);
  }
  if (!readPerformancePeriod(url.search)) return;
  if (value.days === 7) url.searchParams.delete("period");
  if (url.search !== window.location.search) {
    window.history.replaceState(
      window.history.state,
      "",
      url.pathname + url.search + url.hash,
    );
    window.dispatchEvent(new Event(event));
  }
}
