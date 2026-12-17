import { beforeEach, expect, it, vi } from "vitest";
import { loadPerformanceRange, runPerformanceJob } from "../performance-jobs";
import { clearPerformanceSession } from "../performance-session-cache";
beforeEach(() => {
  clearPerformanceSession("job-owner");
  vi.unstubAllGlobals();
});
it("shares background and foreground work and allows a failed attempt to retry", async () => {
  let resolve!: (value: string) => void;
  const run = vi.fn(() => new Promise<string>((r) => (resolve = r)));
  const first = runPerformanceJob("job-owner", "sharing", run);
  const second = runPerformanceJob("job-owner", "sharing", run);
  await Promise.resolve();
  expect(run).toHaveBeenCalledTimes(1);
  resolve("done");
  expect(await first).toBe("done");
  expect(await second).toBe("done");
  await runPerformanceJob("job-owner", "sharing", run);
  expect(run).toHaveBeenCalledTimes(1);
  const fail = vi
    .fn()
    .mockRejectedValueOnce(Error("temporary"))
    .mockResolvedValue("recovered");
  await expect(runPerformanceJob("job-owner", "retry", fail)).rejects.toThrow(
    "temporary",
  );
  expect(await runPerformanceJob("job-owner", "retry", fail)).toBe("recovered");
});
it("loads ranges once automatically but supports explicit Update and isolates accounts", async () => {
  const fetcher = vi.fn(async (url: string, options?: RequestInit) =>
    Response.json(
      options?.method
        ? { ok: true }
        : {
            clients: [{ id: "client", connected: true, propertyId: "123" }],
            snapshots: [{ days: 7, data: {}, fresh: true, error: null }],
          },
    ),
  );
  vi.stubGlobal("fetch", fetcher);
  await Promise.all([
    loadPerformanceRange("job-owner", "website", "client", { days: 7 }),
    loadPerformanceRange("job-owner", "website", "client", { days: 7 }),
  ]);
  expect(
    fetcher.mock.calls.filter((c) => c[1]?.method === "POST"),
  ).toHaveLength(1);
  await loadPerformanceRange("job-owner", "website", "client", { days: 7 });
  expect(
    fetcher.mock.calls.filter((c) => c[1]?.method === "POST"),
  ).toHaveLength(1);
  await loadPerformanceRange(
    "job-owner",
    "website",
    "client",
    { days: 7 },
    true,
  );
  expect(
    fetcher.mock.calls.filter((c) => c[1]?.method === "POST"),
  ).toHaveLength(2);
  await loadPerformanceRange("job-owner", "website", "client", { days: 30 });
  expect(
    JSON.parse(
      String(
        fetcher.mock.calls.findLast((c) => c[1]?.method === "POST")![1]!.body,
      ),
    ),
  ).toEqual({ days: 30 });
});
it("does not fetch provider data for unlinked dashboards", async () => {
  const fetcher = vi.fn(async () =>
    Response.json({
      clients: [{ id: "unlinked", connected: false, siteUrl: null }],
      snapshots: [],
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  await loadPerformanceRange("job-owner", "search", "unlinked", { days: 7 });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("propagates genuine provider errors without marking the range complete", async () => {
  let succeed = false;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) =>
    Response.json(
      options?.method
        ? succeed
          ? { ok: true }
          : { error: "provider offline" }
        : {
            clients: [
              { id: "retry-client", connected: true, propertyId: "123" },
            ],
            snapshots: [],
          },
      { status: options?.method && !succeed ? 502 : 200 },
    ),
  );
  vi.stubGlobal("fetch", fetcher);
  await expect(
    loadPerformanceRange("job-owner", "website", "retry-client", { days: 7 }),
  ).rejects.toThrow("provider offline");
  succeed = true;
  await expect(
    loadPerformanceRange("job-owner", "website", "retry-client", { days: 7 }),
  ).resolves.toBeDefined();
  expect(
    fetcher.mock.calls.filter((c) => c[1]?.method === "POST"),
  ).toHaveLength(2);
});
it("keeps job results isolated by owner", async () => {
  expect(
    await runPerformanceJob(
      "owner-a",
      "same-client-and-dates",
      async () => "a",
    ),
  ).toBe("a");
  expect(
    await runPerformanceJob(
      "owner-b",
      "same-client-and-dates",
      async () => "b",
    ),
  ).toBe("b");
});
it("joins an existing server refresh instead of treating its lease as a failed load", async () => {
  vi.useFakeTimers();
  try {
    let reads = 0;
    const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
      if (options?.method)
        return Response.json({ error: "Already running" }, { status: 429 });
      reads++;
      return Response.json({
        clients: [
          {
            id: "poll-client",
            connected: true,
            siteUrl: "https://example.test",
          },
        ],
        snapshots: [
          {
            days: 7,
            data: reads >= 3 ? { ready: true } : null,
            error: null,
            fresh: reads >= 3,
            refreshing: reads === 2,
          },
        ],
      });
    });
    vi.stubGlobal("fetch", fetcher);
    const result = loadPerformanceRange("job-owner", "search", "poll-client", {
      days: 7,
    });
    await vi.runAllTimersAsync();
    expect((await result).snapshots[0].data).toEqual({ ready: true });
    expect(
      fetcher.mock.calls.filter((c) => c[1]?.method === "POST"),
    ).toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
});
it("reloads a custom range when another custom report has replaced its server snapshot", async () => {
  let snapshot: unknown;
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method) {
      const body = JSON.parse(String(options.body));
      snapshot = {
        days: 0,
        rangeStart: body.customRange.startIso,
        rangeEnd: body.customRange.endIso,
        data: {},
        fresh: true,
        error: null,
      };
      return Response.json({ ok: true });
    }
    return Response.json({
      clients: [{ id: "custom-client", connected: true, propertyId: "123" }],
      snapshots: snapshot ? [snapshot] : [],
    });
  });
  vi.stubGlobal("fetch", fetcher);
  const a = { days: "custom" as const, start: "2026-11-01", end: "2026-11-07" },
    b = { days: "custom" as const, start: "2026-11-08", end: "2026-11-14" };
  await loadPerformanceRange("job-owner", "website", "custom-client", a);
  await loadPerformanceRange("job-owner", "website", "custom-client", b);
  await loadPerformanceRange("job-owner", "website", "custom-client", a);
  expect(
    fetcher.mock.calls.filter((c) => c[1]?.method === "POST"),
  ).toHaveLength(3);
});
it("prepares the new reporting day once instead of reusing yesterday's completed job forever",async()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-09T12:00:00Z"));
 try{
  const fetcher=vi.fn(async(_url:string,options?:RequestInit)=>Response.json(options?.method?{ok:true}:{clients:[{id:"daily-client",connected:true,propertyId:"123"}],snapshots:[{days:7,data:{property:{timezone:"UTC"}},fresh:true}]}));vi.stubGlobal("fetch",fetcher);
  await loadPerformanceRange("job-owner","website","daily-client",{days:7});await loadPerformanceRange("job-owner","website","daily-client",{days:7});
  expect(fetcher.mock.calls.filter(([,o])=>o?.method==="POST")).toHaveLength(1);
  vi.setSystemTime(new Date("2026-12-10T12:00:00Z"));await loadPerformanceRange("job-owner","website","daily-client",{days:7});
  expect(fetcher.mock.calls.filter(([,o])=>o?.method==="POST")).toHaveLength(2);
 }finally{vi.useRealTimers();}
});
it("reuses prepared results for an hour but permits a manual update immediately",async()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));
 try{
  const run=vi.fn(async()=>"data");await runPerformanceJob("hour-owner","range",run,false,3600000);
  vi.advanceTimersByTime(59*60000);await runPerformanceJob("hour-owner","range",run,false,3600000);expect(run).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(60001);await runPerformanceJob("hour-owner","range",run,false,3600000);expect(run).toHaveBeenCalledTimes(2);
  await runPerformanceJob("hour-owner","range",run,true,3600000);expect(run).toHaveBeenCalledTimes(3);
 }finally{vi.useRealTimers();}
});

it("does not repeat the default automatic range after an hour; explicit Update still refreshes",async()=>{
 vi.useFakeTimers();
 try {
  const fetcher=vi.fn(async(_url:string,options?:RequestInit)=>Response.json(options?.method?{ok:true}:{clients:[{id:"session-default",connected:true,propertyId:"123"}],snapshots:[{days:30,data:{},fresh:true}]}));
  vi.stubGlobal("fetch",fetcher);
  await loadPerformanceRange("job-owner","website","session-default",{days:30});
  vi.advanceTimersByTime(2*60*60*1000);
  await loadPerformanceRange("job-owner","website","session-default",{days:30});
  expect(fetcher.mock.calls.filter(c=>c[1]?.method==="POST")).toHaveLength(1);
  await loadPerformanceRange("job-owner","website","session-default",{days:30},true);
  expect(fetcher.mock.calls.filter(c=>c[1]?.method==="POST")).toHaveLength(2);
 } finally {vi.useRealTimers();}
});
