import { channel } from "node:diagnostics_channel";
import type { IncomingMessage, ServerResponse } from "node:http";
import { countReadings, type Counter, type ServerMetric } from "./histograms";
import { isPerformanceCheck, pageGroup, type Page } from "./pages";
import { persist, receivingRelease } from "./store";

// Node's HTTP lifecycle includes routing, authentication, rendering and the
// streamed response. It excludes the proxy and browser network round trip.
export function classifyRequest(req: Pick<IncomingMessage, "url" | "method" | "headers">) {
  const { headers, method, url } = req;
  if (!url?.startsWith("/") || headers["next-router-prefetch"] ||
      headers["next-router-segment-prefetch"] || headers.purpose === "prefetch" ||
      String(headers["sec-purpose"]).includes("prefetch")) return null;
  if (url.startsWith("/_next/")) return null;
  const target = new URL(url, "http://localhost");
  const path = target.pathname;
  let page: Page | null;
  let metric: ServerMetric;
  if (method === "POST" && /^\/api\/clients\/[^/]+\/website-overview$/.test(path)) {
    page = "ga4";
    metric = "update";
  } else if (method === "GET" && path === "/api/website-overview") {
    page = target.searchParams.has("clientId") ? "ga4" : "portfolio";
    metric = "overview";
  } else if (method === "GET" && !path.startsWith("/api/")) {
    page = pageGroup(target);
    if (!page) return null;
    metric = headers.rsc === "1" ? "route" : "document";
  } else return null;
  const agent = headers["user-agent"] ?? "";
  const check = /HeadlessChrome|Playwright|curl\/|bot\b|crawler|spider|lighthouse/i.test(agent)
    || headers["x-nre-performance-check"] === "1" || isPerformanceCheck(target);
  const mobile = headers["sec-ch-ua-mobile"];
  const handheld = mobile ? mobile === "?1" : /mobile|android|iphone|ipad/i.test(agent);
  return { page, metric, check, device: handheld ? "mobile" as const : "desktop" as const };
}

// Keep database work off the request path. Bound memory if storage is slow.
// A process restart can lose the last few seconds of server observations.
let pending = new Map<string, Counter>();
let scheduled = false;
function scheduleFlush() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(async () => {
    const batch = pending;
    pending = new Map();
    try {
      await persist(batch);
    } catch {
      console.warn("[site performance] server counters unavailable");
    } finally {
      scheduled = false;
      if (pending.size) scheduleFlush();
    }
  }, 5000).unref();
}

function observe(input: unknown) {
  // Exceptions thrown inside diagnostics_channel subscribers can terminate Node.
  try {
    const { request, response } = input as { request: IncomingMessage; response: ServerResponse };
    const start = performance.now();
    const group = classifyRequest(request);
    if (!group) return;
    response.once("finish", () => {
      try {
        if (response.statusCode < 200 || response.statusCode >= 300 || pending.size >= 1024) return;
        countReadings(pending, {
          ...group,
          readings: { [group.metric]: Math.ceil(performance.now() - start) },
        }, receivingRelease, Date.now());
        scheduleFlush();
      } catch { /* optional diagnostics */ }
    });
  } catch { /* malformed or unsupported request */ }
}

export function startResponseMonitoring() {
  const state = globalThis as typeof globalThis & { nreResponseMonitoring?: boolean };
  if (state.nreResponseMonitoring) return;
  channel("http.server.request.start").subscribe(observe);
  state.nreResponseMonitoring = true;
}
