import { beforeEach, describe, it, expect, vi } from "vitest";
vi.mock("../../ga4-api", () => ({
  runGa4Report: vi.fn(),
  fetchGa4PropertyMetadata: vi.fn(),
}));
import { runGa4Report, fetchGa4PropertyMetadata } from "../../ga4-api";
import { fetchWebsiteSnapshot, ga4Number } from "../fetch";
import {
  WEBSITE_METRICS,
  websitePeriods,
  websiteInsights,
  parseWebsiteSnapshot,
  websiteSnapshotFresh,
} from "../model";
const now = new Date("2026-11-20T12:00:00Z");
const current = {
  activeUsers: 75,
  eventCount: 430,
  sessions: 100,
  totalUsers: 80,
  newUsers: 60,
  engagedSessions: 70,
  engagementRate: 0.7,
  bounceRate: 0.3,
  screenPageViews: 150,
  keyEvents: 25,
  sessionKeyEventRate: 0.1,
  averageSessionDuration: 90,
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchGa4PropertyMetadata).mockResolvedValue({
    propertyId: "552954256",
    displayName: "NextReport",
    timezone: "Asia/Kolkata",
    currency: "INR",
  });
  vi.mocked(runGa4Report).mockImplementation(
    async (_token, _property, body) => {
      const metricNames = body.metrics.map((m) => m.name),
        dimensionNames = body.dimensions?.map((d) => d.name) ?? [];
      let values = metricNames.map((name) =>
        String(current[name as keyof typeof current]),
      );
      let dimensions: string[] = [];
      if (dimensionNames[0] === "sessionDefaultChannelGroup") {
        dimensions = ["Organic Search"];
        values = metricNames.map((name) =>
          String(current[name as keyof typeof current]),
        );
      }
      if (dimensionNames[0] === "landingPage") {
        dimensions = ["/pricing"];
        values = metricNames.map((name) =>
          String(current[name as keyof typeof current]),
        );
      }
      if (dimensionNames[0] === "deviceCategory") dimensions = ["mobile"];
      if (dimensionNames[0] === "country") dimensions = ["India"];
      if (dimensionNames[0] === "pageTitle") dimensions = ["Pricing"];
      if (dimensionNames[0] === "date") {
        dimensions = ["20261119"];
        values = metricNames.map((name) =>
          String(current[name as keyof typeof current]),
        );
      }
      return {
        metricHeaders: metricNames.map((name) => ({ name })),
        dimensionHeaders: dimensionNames.map((name) => ({ name })),
        rows: [
          {
            dimensionValues: dimensions.map((value) => ({ value })),
            metricValues: values.map((value) => ({ value })),
          },
        ],
        rowCount: 1,
      };
    },
  );
});
describe("GA4 data contracts", () => {
  it("reads period metrics from rows, not absent totals, in property timezone", async () => {
    const s = await fetchWebsiteSnapshot("token", "552954256", 7, now);
    expect(s.current).toEqual(current);
    expect(s.devices).toMatchObject([{name: "mobile", sessions: 100, engagedSessions: 70, keyEvents: 25, activeUsers: 75, eventCount: 430, engagementRate: 0.7, bounceRate: 0.3, sessionKeyEventRate: 0.1, averageSessionDuration: 90}]);
    expect(s.countries).toEqual([{name: "India", activeUsers: 75}]);
    expect(s.pageTitles).toEqual([{name: "Pricing", screenPageViews: 150}]);
    expect(s.property.timezone).toBe("Asia/Kolkata");
    expect(s.currentPeriod).toEqual({
      startIso: "2026-11-13",
      endIso: "2026-11-19",
    });
    expect(s.channels[0].name).toBe("Organic Search");
    expect(s.pages).toEqual([]);
    expect(vi.mocked(runGa4Report).mock.calls.some(call => call[2].dimensions?.some(d => d.name === "landingPage"))).toBe(false);
    expect(s.current.sessionKeyEventRate).toBe(0.1);
    expect(s.current.keyEvents! / s.current.sessions!).toBe(0.25);
  });
  it("keeps each request within ten metrics and excludes landing query strings", async () => {
    await fetchWebsiteSnapshot("token", "552954256", 30, now);
    for (const call of vi.mocked(runGa4Report).mock.calls) {
      expect(call[2].metrics.length).toBeLessThanOrEqual(10);
      expect(
        call[2].dimensions?.some(
          (d) => d.name === "landingPagePlusQueryString",
        ),
      ).not.toBe(true);
    }
  });
  it("treats a successful zero-row report as an empty period, not a connection failure", async () => {
    vi.mocked(runGa4Report).mockResolvedValue({ rowCount: 0 });
    const snapshot = await fetchWebsiteSnapshot("token", "552954256", 7, now);
    expect(snapshot.empty).toBe(true);
    expect(snapshot.channels).toEqual([]);
    expect(snapshot.trend).toEqual([]);
    expect(snapshot.property.propertyId).toBe("552954256");
  });
  it("keeps new requests bounded and ranks dimensions by their own metric", async () => {
    const original = vi.mocked(runGa4Report).getMockImplementation()!;
    let active = 0, peak = 0;
    vi.mocked(runGa4Report).mockImplementation(async (...args) => {
      active++; peak = Math.max(peak, active);
      try { return await original(...args); } finally { active--; }
    });
    const snapshot = await fetchWebsiteSnapshot("token", "552954256", 30, now);
    expect(peak).toBeLessThanOrEqual(5);
    for (const [dimension, metric] of [["country", "activeUsers"], ["pageTitle", "screenPageViews"]]) {
      const call = vi.mocked(runGa4Report).mock.calls.find(args => args[2].dimensions?.[0]?.name === dimension)!;
      expect(call[2].orderBys).toEqual([{metric: {metricName: metric}, desc: true}]);
      expect(call[2].limit).toBe(10);
    }
    const legacy = JSON.parse(JSON.stringify(snapshot));
    delete legacy.current.activeUsers; delete legacy.current.eventCount;
    delete legacy.previous.activeUsers; delete legacy.previous.eventCount;
    delete legacy.countries; delete legacy.pageTitles; delete legacy.devices;
    const parsed = parseWebsiteSnapshot(JSON.stringify(legacy), "552954256", 30);
    expect(parsed).not.toBeNull();
    expect(parsed!.current.activeUsers).toBeUndefined();
  });
  it("keeps missing metric values unavailable", async () => {
    vi.mocked(runGa4Report).mockResolvedValue({
      metricHeaders: WEBSITE_METRICS.map((name) => ({ name })),
      rows: [{ metricValues: [] }],
    });
    await expect(
      fetchWebsiteSnapshot("token", "552954256", 7, now),
    ).rejects.toThrow("headers");
    expect(ga4Number("")).toBeNull();
    expect(ga4Number("not set")).toBeNull();
    expect(ga4Number("0")).toBe(0);
  });
  it("does not silently turn an invalid response into zero traffic", async () => {
    vi.mocked(runGa4Report).mockResolvedValue({});
    await expect(
      fetchWebsiteSnapshot("token", "552954256", 7, now),
    ).rejects.toThrow("headers");
  });
  it("suppresses confident interpretations when GA4 reports thresholds", async () => {
    const original = vi.mocked(runGa4Report).getMockImplementation()!;
    vi.mocked(runGa4Report).mockImplementation(async (...args) => ({
      ...(await original(...args)),
      metadata: { subjectToThresholding: true },
    }));
    const s = await fetchWebsiteSnapshot("token", "552954256", 7, now);
    expect(s.warnings).toHaveLength(1);
    expect(websiteInsights(s)).toEqual([
      expect.stringContaining("data-quality limits"),
    ]);
  });
  it("keeps channel pages complete instead of truncating to top channels", async () => {
    const original = vi.mocked(runGa4Report).getMockImplementation()!;
    vi.mocked(runGa4Report).mockImplementation(async (...args) => {
      const r = await original(...args);
      if (args[2].dimensions?.[0]?.name !== "sessionDefaultChannelGroup")
        return r;
      return {
        ...r,
        rowCount: 101,
        rows:
          args[2].offset === 100
            ? [
                {
                  dimensionValues: [{ value: "Unassigned" }],
                  metricValues: args[2].metrics.map(() => ({ value: "1" })),
                },
              ]
            : Array.from({ length: 100 }, (_, i) => ({
                dimensionValues: [{ value: `Channel ${i}` }],
                metricValues: args[2].metrics.map(() => ({ value: "1" })),
              })),
      };
    });
    const s = await fetchWebsiteSnapshot("token", "552954256", 7, now);
    expect(s.channels).toHaveLength(101);
    expect(s.channels[100].name).toBe("Unassigned");
  });
});
describe("calendar and summary", () => {
  it("uses the GA4 local day across year boundaries", () =>
    expect(
      websitePeriods(7, "Asia/Kolkata", new Date("2026-12-31T20:00Z")),
    ).toEqual({
      currentPeriod: { startIso: "2026-12-25", endIso: "2026-12-31" },
      previousPeriod: { startIso: "2026-12-18", endIso: "2026-12-24" },
    }));
  it("compares rates in percentage points, not event count/session ratios", async () => {
    const s = await fetchWebsiteSnapshot("token", "552954256", 7, now);
    s.previous.engagementRate = 0.5;
    expect(websiteInsights(s)).toContain(
      "Engagement rate increased by 20.0 percentage points.",
    );
    expect(websiteInsights(s).join(" ")).not.toContain("25%");
  });
  it("invalidates old periods and wrong properties in cached data", async () => {
    const s = await fetchWebsiteSnapshot("token", "552954256", 7, now);
    s.checkedAt = now.toISOString();
    expect(websiteSnapshotFresh(s, now)).toBe(true);
    expect(websiteSnapshotFresh(s, new Date("2026-11-21T12:00Z"))).toBe(false);
    expect(parseWebsiteSnapshot(JSON.stringify(s), "wrong", 7)).toBeNull();
    expect(parseWebsiteSnapshot(JSON.stringify(s), "552954256", 30)).toBeNull();
  });
});

it("rejects daily rows outside the requested reporting window", async () => {
  const original = vi.mocked(runGa4Report).getMockImplementation()!;
  vi.mocked(runGa4Report).mockImplementation(async (...args) => {
    const r = await original(...args);
    if (args[2].dimensions?.[0]?.name !== "date") return r;
    return {
      ...r,
      rows: r.rows?.map((row) => ({
        ...row,
        dimensionValues: [{ value: "20260101" }],
      })),
    };
  });
  await expect(
    fetchWebsiteSnapshot("token", "552954256", 7, now),
  ).rejects.toThrow("outside");
});
it("rejects duplicate channel rows instead of displaying duplicated delivery", async () => {
  const original = vi.mocked(runGa4Report).getMockImplementation()!;
  vi.mocked(runGa4Report).mockImplementation(async (...args) => {
    const r = await original(...args);
    return args[2].dimensions?.[0]?.name === "sessionDefaultChannelGroup"
      ? { ...r, rowCount: 2, rows: [r.rows![0], r.rows![0]] }
      : r;
  });
  await expect(
    fetchWebsiteSnapshot("token", "552954256", 7, now),
  ).rejects.toThrow("duplicate channel");
});

it("does not call unchanged values an increase or round a small decline into zero", async () => {
  const s = await fetchWebsiteSnapshot("token", "552954256", 7, now);
  s.previous.sessions = s.current.sessions;
  s.previous.engagementRate = 0.7001;
  const copy = websiteInsights(s).join(" ");
  expect(copy).toContain("Sessions were unchanged");
  expect(copy).toContain("decreased by less than 0.1 percentage points");
  expect(copy).not.toContain("-0.0");
});

it("fetches prior-period channels separately and keeps their values distinct", async () => {
  const original = vi.mocked(runGa4Report).getMockImplementation()!;
  vi.mocked(runGa4Report).mockImplementation(async (...args) => {
    const response = await original(...args);
    if (
      args[2].dimensions?.[0]?.name === "sessionDefaultChannelGroup" &&
      args[2].dateRanges[0].endDate === "2026-11-12"
    ) {
      const index = args[2].metrics.findIndex((m) => m.name === "sessions");
      response.rows![0].metricValues![index].value = "40";
    }
    return response;
  });
  const snapshot = await fetchWebsiteSnapshot("token", "552954256", 7, now);
  expect(snapshot.channels[0].sessions).toBe(100);
  expect(snapshot.previousChannels?.[0].sessions).toBe(40);
  const calls = vi
    .mocked(runGa4Report)
    .mock.calls.filter(
      (c) => c[2].dimensions?.[0]?.name === "sessionDefaultChannelGroup",
    );
  expect(calls).toHaveLength(2);
  expect(calls.map((c) => c[2].dateRanges[0])).toEqual(
    expect.arrayContaining([
      { startDate: "2026-11-13", endDate: "2026-11-19" },
      { startDate: "2026-11-06", endDate: "2026-11-12" },
    ]),
  );
});
it("applies prior-only data-quality notices to the whole comparison", async () => {
  const original = vi.mocked(runGa4Report).getMockImplementation()!;
  vi.mocked(runGa4Report).mockImplementation(async (...args) => {
    const response = await original(...args);
    return args[2].dimensions?.[0]?.name === "sessionDefaultChannelGroup" &&
      args[2].dateRanges[0].endDate === "2026-11-12"
      ? { ...response, metadata: { subjectToThresholding: true } }
      : response;
  });
  const snapshot = await fetchWebsiteSnapshot("token", "552954256", 7, now);
  expect(snapshot.warnings).toContain(
    "GA4 privacy thresholds may limit reported data.",
  );
});
it("rejects duplicate rows only present in prior channels", async () => {
  const original = vi.mocked(runGa4Report).getMockImplementation()!;
  vi.mocked(runGa4Report).mockImplementation(async (...args) => {
    const response = await original(...args);
    return args[2].dimensions?.[0]?.name === "sessionDefaultChannelGroup" &&
      args[2].dateRanges[0].endDate === "2026-11-12"
      ? {
          ...response,
          rowCount: 2,
          rows: [response.rows![0], response.rows![0]],
        }
      : response;
  });
  await expect(
    fetchWebsiteSnapshot("token", "552954256", 7, now),
  ).rejects.toThrow("duplicate channel");
});

it("keeps per-snapshot GA4 concurrency at five after adding prior channels", async () => {
  const original = vi.mocked(runGa4Report).getMockImplementation()!;
  let active = 0,
    max = 0;
  vi.mocked(runGa4Report).mockImplementation(async (...args) => {
    active++;
    max = Math.max(max, active);
    try {
      await new Promise((resolve) => setTimeout(resolve, 1));
      return await original(...args);
    } finally {
      active--;
    }
  });
  await fetchWebsiteSnapshot("token", "552954256", 7, now);
  expect(max).toBeLessThanOrEqual(5);
  expect(
    vi
      .mocked(runGa4Report)
      .mock.calls.filter(
        (c) => c[2].dimensions?.[0]?.name === "sessionDefaultChannelGroup",
      ),
  ).toHaveLength(2);
});

it("accepts an explicit zero-row GA4 response without headers as an empty period", async () => {
  vi.mocked(runGa4Report).mockResolvedValue({ rowCount: 0 });
  const snapshot = await fetchWebsiteSnapshot("token", "552954256", 7, now);
  expect(snapshot.empty).toBe(true);
  expect(snapshot.current.sessions).toBeNull();
  expect(snapshot.previous.totalUsers).toBeNull();
  expect(snapshot.trend).toEqual([]);
  expect(snapshot.channels).toEqual([]);
  expect(parseWebsiteSnapshot(JSON.stringify(snapshot), "552954256", 7)).not.toBeNull();
});

it("fetches custom periods and daily metrics without the removed landing-page report", async () => {
  const selection = {startIso:"2026-11-10",endIso:"2026-11-19"};
  const s = await fetchWebsiteSnapshot("token","552954256",selection,now);
  expect(s.rangeMode).toBe("custom");expect(s.days).toBe(10);
  expect(s.previousPeriod).toEqual({startIso:"2026-10-31",endIso:"2026-11-09"});
  expect(s.trend[0].bounceRate).toBe(.3);expect(s.pages).toEqual([]);
  expect(parseWebsiteSnapshot(JSON.stringify(s),"552954256",selection)).not.toBeNull();
  expect(parseWebsiteSnapshot(JSON.stringify(s),"552954256",{...selection,startIso:"2026-11-11"})).toBeNull();
  expect(parseWebsiteSnapshot(JSON.stringify(s),"552954256",7)).toBeNull();
  for (const call of vi.mocked(runGa4Report).mock.calls) expect(call[2].metrics.length).toBeLessThanOrEqual(10);
});

it("joins device event metrics by category rather than response order and preserves zero", async () => {
  const base = vi.mocked(runGa4Report).getMockImplementation()!;
  vi.mocked(runGa4Report).mockImplementation(async (...args) => {
    const response = await base(...args);
    if (args[2].dimensions?.[0]?.name !== "deviceCategory") return response;
    const extra = args[2].metrics[0].name === "activeUsers";
    return {
      ...response,
      rowCount: 2,
      rows: extra
        ? [
            { dimensionValues: [{value: "desktop"}], metricValues: [{value: "40"}, {value: "400"}] },
            { dimensionValues: [{value: "mobile"}], metricValues: [{value: "10"}, {value: "0"}] },
          ]
        : [response.rows![0], {...response.rows![0], dimensionValues: [{value: "desktop"}]}],
    };
  });
  const snapshot = await fetchWebsiteSnapshot("token", "552954256", 7, now);
  expect(snapshot.devices?.find(row=>row.name === "mobile")).toMatchObject({eventCount: 0, activeUsers: 10, engagementRate: .7});
  expect(snapshot.devices?.find(row=>row.name === "desktop")).toMatchObject({eventCount: 400, activeUsers: 40});
});
it("keeps missing supplementary device metrics unavailable rather than inventing zero", async () => {
  const base = vi.mocked(runGa4Report).getMockImplementation()!;
  vi.mocked(runGa4Report).mockImplementation(async (...args) =>
    args[2].dimensions?.[0]?.name === "deviceCategory" && args[2].metrics[0].name === "activeUsers"
      ? {rowCount: 0} : base(...args),
  );
  const snapshot = await fetchWebsiteSnapshot("token", "552954256", 7, now);
  expect(snapshot.devices?.[0]).toMatchObject({eventCount: null, activeUsers: null, sessions: 100, keyEvents: 25});
});
it('joins daily active users/events by date and retains supplementary-only days without inventing core counts',async()=>{
 const base=vi.mocked(runGa4Report).getMockImplementation()!;
 vi.mocked(runGa4Report).mockImplementation(async(...args)=>{
  const response=await base(...args);if(args[2].dimensions?.[0]?.name!=='date'||args[2].metrics[0].name!=='activeUsers')return response;
  return {...response,rowCount:2,rows:[{dimensionValues:[{value:'20261119'}],metricValues:[{value:'70'},{value:'0'}]},{dimensionValues:[{value:'20261118'}],metricValues:[{value:'2'},{value:'7'}]}]};
 });
 const data=await fetchWebsiteSnapshot('token','552954256',7,now);
 expect(data.trend.find(row=>row.date==='20261119')).toMatchObject({activeUsers:70,eventCount:0,sessions:100});
 expect(data.trend.find(row=>row.date==='2026-11-18')).toMatchObject({activeUsers:2,eventCount:7,sessions:null,keyEvents:null});
});
it('does not fill missing supplementary daily metrics with zero',async()=>{
 const base=vi.mocked(runGa4Report).getMockImplementation()!;
 vi.mocked(runGa4Report).mockImplementation(async(...args)=>args[2].dimensions?.[0]?.name==='date'&&args[2].metrics[0].name==='activeUsers'?{rowCount:0}:base(...args));
 const data=await fetchWebsiteSnapshot('token','552954256',7,now);expect(data.trend[0]).toMatchObject({activeUsers:null,eventCount:null,sessions:100});
});
it('rejects duplicate supplementary daily rows',async()=>{
 const base=vi.mocked(runGa4Report).getMockImplementation()!;
 vi.mocked(runGa4Report).mockImplementation(async(...args)=>{const response=await base(...args);return args[2].dimensions?.[0]?.name==='date'&&args[2].metrics[0].name==='activeUsers'?{...response,rowCount:2,rows:[response.rows![0],response.rows![0]]}:response;});
 await expect(fetchWebsiteSnapshot('token','552954256',7,now)).rejects.toThrow('duplicate daily metric');
});
