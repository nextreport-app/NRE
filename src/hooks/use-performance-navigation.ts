"use client";
import { useEffect, useEffectEvent, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import {
  defaultPerformanceDays,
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
  { draft = false }: { draft?: boolean; clientId?: string } = {},
) {
  const defaultDays = defaultPerformanceDays(usePathname() ?? (typeof window!=="undefined"?window.location.pathname:""));
  const marker = useRef<{ ready: boolean; restoring: string | null }>({
    ready: false,
    restoring: null,
  });
  const restore = useEffectEvent(apply);
  useEffect(() => {
    const incoming = readPerformancePeriod(window.location.search);
    marker.current.ready = true;
    if (incoming) {
      marker.current.restoring = JSON.stringify(incoming);
      restore(incoming);
    } else {
      marker.current.restoring = JSON.stringify({ days: defaultDays });
      restore({ days: defaultDays });
    }
  }, [draft, defaultDays]);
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
  if (value.days === defaultPerformanceDays(url.pathname))
    url.searchParams.delete("period");
  if (url.search !== window.location.search) {
    window.history.replaceState(
      window.history.state,
      "",
      url.pathname + url.search + url.hash,
    );
    window.dispatchEvent(new Event(event));
  }
}
