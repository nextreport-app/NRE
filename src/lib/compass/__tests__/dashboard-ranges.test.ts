import { beforeEach, expect, it, vi } from "vitest";
import { loadCompassContext } from "../service";
import { websitePeriods } from "../../website-dashboard/model";
import { gscPeriods } from "../../search-console/model";

const db = vi.hoisted(() => ({
  web: vi.fn(), search: vi.fn(), client: vi.fn(), grant: vi.fn(),
}));
vi.mock("../../prisma", () => ({ prisma: {
  client: { findFirst: db.client }, user: { findUnique: () => ({}) },
  websiteDashboardSnapshot: { findMany: db.web },
  searchConsoleSnapshot: { findMany: db.search },
  performanceInvestigation: { findMany: () => [] }, crmSource: { findUnique: () => null },
} }));
vi.mock("../../client-provider-connections", () => ({ resolveClientUser: db.grant }));
vi.mock("../../website-dashboard/service", () => ({ websiteConnectionKey: () => "wa" }));
vi.mock("../../search-console/service", () => ({ gscConnectionKey: () => "sc" }));

const now = new Date("2026-12-24T02:00:00Z");
const client = { id: "c", userId: "u", currency: "INR", timezone: "Asia/Kolkata",
  ga4PropertyId: "prop", gscSiteUrl: "sc-domain:example.test" };
const webMetric = { sessions: 2, totalUsers: 1, newUsers: 1, engagedSessions: 1,
  engagementRate: .5, bounceRate: .5, screenPageViews: 3, keyEvents: 0,
  sessionKeyEventRate: 0, averageSessionDuration: 5 };
const searchMetric = { clicks: 2, impressions: 20, ctr: .1, position: 3 };
function rows(days: 7 | 30, custom: boolean, date = now) {
  const common = { days, version: 1, checkedAt: date.toISOString(), empty: false,
    trend: [], pages: [] };
  const timezone = "America/Los_Angeles";
  const web = { ...common, ...websitePeriods(days, timezone, date),
    rangeMode: custom ? "custom" : undefined, channels: [], warnings: [],
    property: { propertyId: "prop", timezone, currency: "USD", displayName: "Example" },
    current: webMetric, previous: webMetric };
  const { current, previous } = gscPeriods(days, date);
  const rangeKey = custom ? current.startIso + ":" + current.endIso : String(days);
  const search = { ...common, rangeKey, currentPeriod: current, previousPeriod: previous,
    siteUrl: client.gscSiteUrl, queries: [], countries: [], devices: [],
    current: searchMetric, previous: searchMetric };
  const record = { days: custom ? 0 : days, checkedAt: date, error: null };
  return [{ ...record, dataJson: JSON.stringify(web) },
    { ...record, rangeKey, dataJson: JSON.stringify(search) }] as const;
}
beforeEach(() => {
  db.client.mockResolvedValue(client);
  db.grant.mockResolvedValue({ ga4Enabled: true, ga4RefreshToken: "a", gscEnabled: true, gscRefreshToken: "b" });
  db.web.mockResolvedValue([]); db.search.mockResolvedValue([]);
});
it.each([7, 30] as const)("uses the same %i completed days through date picker and dashboard links", async days => {
  const load = async (custom: boolean) => {
    const [web, search] = rows(days, custom);
    db.web.mockResolvedValue([web]); db.search.mockResolvedValue([search]);
    return (await loadCompassContext("u", "c", days, now)).sources.slice(1, 3);
  };
  const selected = await load(true);
  expect(selected.map(s => s.status)).toEqual(["ready", "ready"]);
  expect(selected.map(s => s.current?.endIso)).toEqual(["2026-12-22","2026-12-20"]);
  expect(selected).toEqual(await load(false));
});
it("uses the latest exact refresh and withholds figures after a provider failure", async () => {
  const [web, search] = rows(7, true);
  const [oldWeb, oldSearch] = rows(7, false, new Date(now.getTime() - 60000));
  db.web.mockResolvedValue([{...web, error:"private"}, oldWeb]);
  db.search.mockResolvedValue([{...search, error:"private"}, oldSearch]);
  const {sources} = await loadCompassContext("u","c",7,now);
  for (const s of sources.slice(1,3)) {
    expect(s).toMatchObject({status:"stale", metrics:[]});
    expect(s.note).toMatch(/failed/i); expect(s.note).not.toContain("private");
  }
});
it("rejects a different calendar day even within the 26-hour freshness window", async () => {
  const [web, search] = rows(7, true, new Date(now.getTime()-86400000));
  db.web.mockResolvedValue([web]); db.search.mockResolvedValue([search]);
  const {sources} = await loadCompassContext("u","c",7,now);
  for (const s of sources.slice(1,3)) {
    expect(s.metrics).toHaveLength(0);
    expect(s.note).toMatch(/^Update/);
  }
});
it("distinguishes missing assets from disconnected providers", async () => {
  db.client.mockResolvedValue({...client, ga4PropertyId:null, gscSiteUrl:null});
  const load = async () => (await loadCompassContext("u","c",7,now)).sources.slice(1,3);
  for (const s of await load()) expect(s.note).toMatch(/^Choose/);
  db.grant.mockResolvedValue({});
  for (const s of await load()) expect(s.note).toMatch(/^Connect/);
});

it("does not attribute a failed unrelated custom request to the current period", async () => {
  db.web.mockResolvedValue([{ days: 0, error: "failed", dataJson: JSON.stringify({
    version: 0, requestedRange: {startIso: "2026-01-01", endIso: "2026-01-03"},
  }) }]);
  const { sources } = await loadCompassContext("u","c",7,now);
  expect(sources[1].note).toMatch(/^Update GA4/);
  expect(sources[1].metrics).toEqual([]);
});
