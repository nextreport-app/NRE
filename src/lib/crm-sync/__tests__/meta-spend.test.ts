import { beforeEach, afterEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  resolve: vi.fn(),
  refresh: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/lib/client-provider-connections", () => ({
  resolveClientUser: m.resolve,
  updateResolvedProviderUser: m.update,
}));
vi.mock("@/lib/meta-token-storage", () => ({
  decryptMetaToken: (s: string) => s,
  encryptMetaToken: (s: string) => s,
}));
vi.mock("@/lib/meta-api", () => ({
  metaApiVersion: () => "v26.0",
  ensureFreshMetaAccessToken: m.refresh,
}));
import { matchMetaSpend } from "../meta-spend";
import { buildRevenueReport } from "../report";
import { config, fields, record } from "./fixture";
import type { Client, User } from "@/generated/prisma/client";
const client = {
  id: "c",
  userId: "u",
  metaAdAccountId: "act_1",
  user: { id: "u" },
} as Client & { user: User };
const snapshot = () =>
  buildRevenueReport(
    [record],
    config,
    fields,
    {
      provider: "hubspot",
      version: 1,
      currency: "USD",
      timezone: "UTC",
      accountId: "1",
    },
    new Date("2026-12-05T12:00Z"),
  );
const reply = (raw: unknown, status = 200) =>
  new Response(JSON.stringify(raw), { status });
let fetcher: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.stubEnv("META_APP_SECRET", "secret");
  m.resolve.mockResolvedValue({
    metaAdsEnabled: true,
    metaAccessToken: "TOKEN",
  });
  m.refresh.mockResolvedValue({ accessToken: "TOKEN", refreshed: false });
  fetcher = vi.fn(async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/campaigns"))
      return reply({
        data: [
          { id: "123", name: "Matched campaign" },
          { id: "777", name: "Spend without CRM" },
        ],
      });
    if (url.pathname.endsWith("/insights")) {
      const range = JSON.parse(url.searchParams.get("time_range")!);
      return reply({
        data: [
          {
            campaign_id: "123",
            campaign_name: "Matched campaign",
            spend: "200.00",
            date_start: range.since,
            date_stop: range.until,
          },
          {
            campaign_id: "777",
            campaign_name: "Spend without CRM",
            spend: "50.00",
            date_start: range.since,
            date_stop: range.until,
          },
        ],
      });
    }
    return reply({ id: "act_1", currency: "USD", timezone_name: "UTC" });
  });
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it("joins verified account/currency/calendar spend by campaign ID without adding Meta conversions", async () => {
  const result = await matchMetaSpend(client, snapshot(), Date.now() + 60000);
  expect(result.campaigns[0]).toMatchObject({
    campaignId: "123",
    match: "matched",
    qualified: 1,
    spend: 200,
    costPerCustomer: 200,
  });
  expect(result.campaigns[1]).toMatchObject({
    match: "no-crm-records",
    spend: 50,
    customers: null,
  });
  for (const call of fetcher.mock.calls) {
    expect(String(call[0])).not.toContain("TOKEN");
    expect(String(call[0])).toContain("graph.facebook.com");
  }
});
it("withholds costs for a different currency or reporting calendar", async () => {
  for (const metadata of [
    { id: "act_1", currency: "INR", timezone_name: "UTC" },
    { id: "act_1", currency: "USD", timezone_name: "America/New_York" },
  ]) {
    fetcher.mockResolvedValue(reply(metadata));
    const result = await matchMetaSpend(client, snapshot(), Date.now() + 60000);
    expect(result.campaigns[0].spend).toBeNull();
    expect(result.metaStatus).toMatch(/currency differs|timezone differs/);
  }
});
it("never converts missing/partial Meta results into zero cost", async () => {
  const original = fetcher.getMockImplementation()! as (
    input: unknown,
  ) => Promise<Response>;
  fetcher.mockImplementation((input) =>
    new URL(String(input)).pathname.endsWith("/insights")
      ? Promise.resolve(reply({ error: { message: "SECRET TOKEN" } }, 403))
      : original(input),
  );
  const result = await matchMetaSpend(client, snapshot(), Date.now() + 60000);
  expect(result.campaigns[0].spend).toBeNull();
  expect(result.metaStatus).toContain("could not be fully verified");
  expect(result.metaStatus).not.toContain("SECRET");
});
it("rejects duplicate or out-of-window insight rows", async () => {
  const original = fetcher.getMockImplementation()! as (
    input: unknown,
  ) => Promise<Response>;
  fetcher.mockImplementation((input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/insights"))
      return Promise.resolve(
        reply({
          data: [
            {
              campaign_id: "123",
              spend: "200",
              date_start: "2020-01-01",
              date_stop: "2020-01-02",
            },
          ],
        }),
      );
    return original(input);
  });
  expect(
    (await matchMetaSpend(client, snapshot(), Date.now() + 60000)).campaigns[0]
      .spend,
  ).toBeNull();
});
it("does not query spend for a window containing only immature acquisitions", async () => {
  const report = { ...snapshot(), maturePeriod: null };
  expect(await matchMetaSpend(client, report, Date.now() + 60000)).toEqual(
    report,
  );
  expect(fetcher).not.toHaveBeenCalled();
});
