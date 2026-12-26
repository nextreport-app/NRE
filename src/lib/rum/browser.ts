import { isPerformanceCheck, pageGroup, type Device, type Page, type Readings, type Sample } from "./pages";

export function privacyOptOut() {
  return navigator.doNotTrack === "1" || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

export function sendSample(sample: Sample) {
  if (privacyOptOut()) return;
  // sendBeacon would attach the session cookie and potentially a private
  // dashboard URL as Referer. Keep the request credentialless, even on exit.
  try {
    void fetch("/api/public/performance", {
      method: "POST", mode: "same-origin", credentials: "omit", referrerPolicy: "no-referrer",
      keepalive: true, headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sample),
    }).catch(() => {});
  } catch { /* optional */ }
}

type Vital = { name: string; value: number; navigationType?: string };
const windowMs = 5000;

function observeView(page: Page, start: number, documentLoad: boolean) {
  const device: Device = matchMedia("(max-width: 767px)").matches ? "mobile" : "desktop";
  const check = navigator.webdriver === true || isPerformanceCheck(new URL(location.href));
  const readings: Readings = {};
  const seen = new Set<keyof Readings>();
  let active = true;
  let initial = true;
  function add(name: keyof Readings, value: number) {
    if (!active || seen.has(name) || !Number.isFinite(value) || value < 0) return;
    seen.add(name);
    readings[name] = Math.min(name === "CLS" ? 10000 : name === "tasks" ? 100 : 300000, Math.ceil(value));
  }
  function flush() {
    if (!active || !Object.keys(readings).length) return;
    sendSample({ page, device, check, readings: { ...readings } });
    for (const name of seen) delete readings[name];
  }
  function ready() {
    if (page !== "ga4") return;
    const mark = performance.getEntriesByName("nre:ga4-ready", "mark").find(entry => entry.startTime >= start);
    if (!mark) return;
    add(documentLoad ? "ready" : "readySPA", mark.startTime - start);
    if (!initial) flush();
  }
  if (!documentLoad) add("transition", performance.now() - start);
  ready();
  window.addEventListener("nre:ga4-ready", ready);
  let blocking = 0;
  let tasks = 0;
  function consume(entries: PerformanceEntry[]) {
    for (const entry of entries) {
      if (entry.startTime < start || entry.startTime >= start + windowMs) continue;
      tasks++;
      blocking += Math.max(0, entry.duration - 50);
    }
  }
  let observer: PerformanceObserver | undefined;
  if (typeof PerformanceObserver !== "undefined" &&
      PerformanceObserver.supportedEntryTypes?.includes("longtask") && performance.now() < start + windowMs) {
    try {
      observer = new PerformanceObserver(list => consume(list.getEntries()));
      observer.observe({ type: "longtask", buffered: true });
    } catch { observer = undefined; }
  }
  function loadTime() {
    if (!documentLoad) return;
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (navigation && navigation.loadEventEnd > 0) add("load", navigation.loadEventEnd);
  }
  const timer = window.setTimeout(() => {
    if (observer) {
      consume(observer.takeRecords());
      observer.disconnect();
      add("tasks", tasks);
      add("blocking", blocking);
    }
    loadTime();
    initial = false;
    flush();
  }, Math.max(0, start + windowMs - performance.now()));
  return {
    vital({ name, value, navigationType }: Vital) {
      // The framework reports document metrics even after client navigation.
      // Never relabel those as the destination's Web Vitals.
      if (!documentLoad || navigationType === "soft-navigation" || navigationType === "back-forward-cache") return;
      if (name === "CLS") add(name, value * 1000);
      if (name === "TTFB" || name === "FCP" || name === "LCP" || name === "INP") add(name, value);
    },
    finish(send: boolean) {
      window.clearTimeout(timer);
      observer?.disconnect();
      window.removeEventListener("nre:ga4-ready", ready);
      if (send) {
        loadTime();
        flush();
      }
      active = false;
    },
  };
}

export function startMonitor() {
  let view: ReturnType<typeof observeView> | undefined;
  let transition: number | undefined;
  let first = true;
  const begin = () => { transition = performance.now(); };
  const finish = () => {
    view?.finish(true);
    view = undefined;
  };
  const hide = () => {
    // Let Web Vitals finalize INP and CLS before flushing on background.
    if (document.visibilityState === "hidden") queueMicrotask(finish);
  };
  window.addEventListener("nre:route-start", begin);
  document.addEventListener("visibilitychange", hide);
  // Chromium can emit pagehide before visibilitychange. Ending the view on
  // pagehide would discard the final CLS and INP delivered by Web Vitals.
  if (!("onvisibilitychange" in document)) window.addEventListener("pagehide", finish);
  return {
    vital(metric: Vital) { view?.vital(metric); },
    visit() {
      finish();
      const start = transition;
      transition = undefined;
      const initial = first && start === undefined;
      first = false;
      if (document.visibilityState === "hidden" || privacyOptOut()) return;
      const page = pageGroup(new URL(location.href));
      if (!page) return;
      if (initial) {
        const nav = performance.getEntriesByType("navigation")[0];
        if (!nav || pageGroup(new URL(nav.name)) !== page) return;
      } else if (start === undefined || performance.now() - start > 120000) return;
      view = observeView(page, start ?? 0, initial);
    },
    stop() {
      // A consent change discards pending metrics, including exit callbacks.
      view?.finish(false);
      view = undefined;
      window.removeEventListener("nre:route-start", begin);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", finish);
    },
  };
}
