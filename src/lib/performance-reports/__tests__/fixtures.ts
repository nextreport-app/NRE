import type { WebsiteSnapshot } from "../../website-dashboard/model";
import type { GscSnapshot } from "../../search-console/model";
const currentPeriod = { startIso: "2026-12-01", endIso: "2026-12-07" },
  previousPeriod = { startIso: "2026-11-24", endIso: "2026-11-30" };
const metrics = {
  sessions: 27,
  totalUsers: 11,
  newUsers: 9,
  engagedSessions: 15,
  engagementRate: 15 / 27,
  bounceRate: 12 / 27,
  screenPageViews: 57,
  keyEvents: 0,
  sessionKeyEventRate: 0,
  averageSessionDuration: 414,
  activeUsers: 11,
  eventCount: 134,
};
export const website: WebsiteSnapshot = {
  version: 1,
  days: 7,
  checkedAt: "2026-12-08T12:00:00.000Z",
  property: {
    propertyId: "123",
    displayName: "Client website",
    timezone: "Asia/Calcutta",
    currency: "USD",
  },
  currentPeriod,
  previousPeriod,
  current: metrics,
  previous: { ...metrics, sessions: 28, engagementRate: 0.643 },
  channels: [
    {
      name: "Organic Search",
      sessions: 20,
      engagedSessions: 10,
      engagementRate: 0.5,
      keyEvents: 0,
      sessionKeyEventRate: 0,
    },
  ],
  pages: [
    { name: "/landing", sessions: 27, engagementRate: 0.55, keyEvents: 0 },
  ],
  devices: [
    { name: "mobile", sessions: 27, engagedSessions: 15, keyEvents: 0 },
  ],
  countries: [{ name: "India", activeUsers: 11 }],
  trend: [
    { date: "20261201", sessions: 0, keyEvents: 0 },
    { date: "20261203", sessions: 27, keyEvents: 0 },
  ],
  warnings: [],
  empty: false,
};
const m = { clicks: 10, impressions: 100, ctr: 0.1, position: 3.2 };
export const search: GscSnapshot = {
  version: 1,
  days: 7,
  rangeKey: "7",
  siteUrl: "sc-domain:example.com",
  checkedAt: website.checkedAt,
  currentPeriod,
  previousPeriod,
  current: m,
  previous: { ...m, clicks: 5, impressions: 50 },
  trend: [
    { name: "2026-12-01", ...m, clicks: 0 },
    { name: "2026-12-03", ...m },
  ],
  queries: [{ name: "Client & product <search>", ...m }],
  pages: [{ name: "https://example.com/" + "long-path/".repeat(20), ...m }],
  countries: [{ name: "ind", ...m }],
  devices: [{ name: "MOBILE", ...m }],
  empty: false,
};
