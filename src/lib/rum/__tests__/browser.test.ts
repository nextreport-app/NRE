import { afterEach, expect, it, vi } from "vitest";
import { startMonitor } from "../browser";

const post = vi.fn().mockResolvedValue(null);
function setup() {
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible", onvisibilitychange: null });
  const win = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
  const location = { href: "https://nextreport.net/pricing?private=value" };
  const entry = { name: location.href, loadEventEnd: 301 };
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", win);
  vi.stubGlobal("location", location);
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.stubGlobal("performance", { now: () => 500, getEntriesByType: () => [entry], getEntriesByName: () => [] });
  vi.stubGlobal("navigator", { webdriver: false });
  vi.stubGlobal("fetch", post);
  const monitor = startMonitor();
  monitor.visit();
  return { doc, win, location, monitor };
}
afterEach(() => { vi.unstubAllGlobals(); post.mockClear(); });

it("allows Chromium to finalize after pagehide and sends each reading just once", async () => {
  const { doc, win, monitor } = setup();
  win.dispatchEvent(new Event("pagehide"));
  monitor.vital({ name: "CLS", value: 0.05 });
  monitor.vital({ name: "INP", value: 87 });
  monitor.vital({ name: "INP", value: 88 });
  doc.visibilityState = "hidden";
  doc.dispatchEvent(new Event("visibilitychange"));
  await Promise.resolve();
  monitor.stop();
  expect(post).toHaveBeenCalledTimes(1);
  const [url, init] = post.mock.calls[0];
  expect(url).toBe("/api/public/performance");
  expect(init).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer", keepalive: true, mode: "same-origin" });
  expect(JSON.parse(init.body)).toEqual({ page: "pricing", device: "mobile", check: false, readings: { CLS: 50, INP: 87, load: 301 } });
});

it("discards pending work on withdrawal or privacy opt out", () => {
  for (const signal of [{ doNotTrack: "1" }, { globalPrivacyControl: true }, {}]) {
    const { win, monitor } = setup();
    monitor.vital({ name: "FCP", value: 123 });
    vi.stubGlobal("navigator", signal);
    if (Object.keys(signal).length) monitor.visit();
    monitor.stop();
    win.dispatchEvent(new Event("pagehide"));
  }
  expect(post).not.toHaveBeenCalled();
});

it("keeps document vitals off subsequent in-app routes and drops sensitive paths", () => {
  const { monitor, win, location } = setup();
  win.dispatchEvent(new Event("nre:route-start"));
  location.href = "https://nextreport.net/performance/google-analytics?client=secret&speedCheck=1";
  monitor.visit();
  monitor.vital({ name: "LCP", value: 1234 });
  location.href = "https://nextreport.net/r/token";
  win.dispatchEvent(new Event("nre:route-start"));
  monitor.visit();
  monitor.visit();
  monitor.stop();
  expect(post).toHaveBeenCalledTimes(2);
  expect(JSON.parse(post.mock.calls[1][1].body)).toEqual({ page: "ga4", device: "mobile", check: true, readings: { transition: 0 } });
});
