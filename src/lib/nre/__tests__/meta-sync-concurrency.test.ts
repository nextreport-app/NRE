import { afterEach, beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ daily: vi.fn(), reach: vi.fn(), configs: vi.fn(), catalog: vi.fn() }));
vi.mock("@/lib/meta-api", () => ({ fetchMetaAdAccountInsights: m.daily, fetchMetaAdAccountCampaignPeriodInsights: m.reach, fetchMetaAdSetReportingConfigs: m.configs, fetchMetaCustomConversions: m.catalog }));
import { fetchMetaReportCsv } from "../meta-api-sync/fetch-meta-report-csv";
const input = { accessToken: "test-only", adAccountId: "act_123", timezone: "UTC", currency: "USD", sinceIso: "2026-12-01", untilIso: "2026-12-07" };
beforeEach(() => { vi.clearAllMocks(); m.configs.mockResolvedValue([]); m.catalog.mockResolvedValue([]); });
afterEach(() => vi.useRealTimers());
it("overlaps independent Meta reads while preserving the same selected period and reach", async () => {
  vi.useFakeTimers();
  m.daily.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve([]), 1000)));
  m.reach.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve([{ campaign_name: "Example", reach: "42" }]), 2000)));
  let completed = false;
  const job = fetchMetaReportCsv(input).then(value => { completed = true; return value; });
  expect(m.daily).toHaveBeenCalledOnce(); expect(m.reach).toHaveBeenCalledOnce();
  for (const call of [m.daily, m.reach]) expect(call).toHaveBeenCalledWith(expect.objectContaining({ adAccountId: "act_123", sinceIso: input.sinceIso, untilIso: input.untilIso }));
  await vi.advanceTimersByTimeAsync(1999); expect(completed).toBe(false);
  await vi.advanceTimersByTimeAsync(1); expect(completed).toBe(true);
  const result = await job;
  expect(result.campaignPeriodReachByName).toEqual({ example: 42 });
  expect(result.rowCount).toBe(0);
});
it.each(["daily", "reach"] as const)("fails truthfully if the %s read fails instead of publishing partial data", async failed => {
  m.daily.mockResolvedValue([]); m.reach.mockResolvedValue([]);
  m[failed].mockRejectedValue(new Error("Provider unavailable"));
  await expect(fetchMetaReportCsv(input)).rejects.toThrow("Provider unavailable");
});
