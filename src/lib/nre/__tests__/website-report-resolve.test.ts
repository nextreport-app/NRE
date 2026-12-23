import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_WEBSITE_REPORT_CONFIG } from "../website-report-config";

const mocks = vi.hoisted(() => ({ token: vi.fn(), property: vi.fn(), report: vi.fn() }));
vi.mock("@/lib/ga4-session", () => ({ getGa4AccessTokenForUser: mocks.token }));
vi.mock("@/lib/ga4-api", () => ({ fetchGa4PropertyMetadata: mocks.property }));
vi.mock("@/lib/nre/fetch-ga4-website-report", async original => ({
  ...await original<typeof import("../fetch-ga4-website-report")>(),
  fetchGa4WebsiteReport: mocks.report,
}));
import { resolveWebsiteReportData } from "../website-report-resolve";

const input = {
  userId: "fixture-owner",
  clientId: "fixture-client",
  timezone: "Asia/Kolkata",
  currencySymbol: "₹",
  ga4PropertyId: "123",
  ga4PropertyName: "Audit Site",
  config: DEFAULT_WEBSITE_REPORT_CONFIG,
  dataSource: "api" as const,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-07-01T00:30:00Z"));
  mocks.token.mockResolvedValue("fixture-token");
  mocks.report.mockResolvedValue({ kind: "website" });
});
afterEach(() => vi.useRealTimers());

it.each([["USD", "$"], ["JPY", "JPY "]])("uses the property calendar and %s revenue units ahead of workspace defaults", async (currency, symbol) => {
  mocks.property.mockResolvedValue({ propertyId: "123", timezone: "America/Los_Angeles", currency });
  await resolveWebsiteReportData(input);
  expect(mocks.report).toHaveBeenCalledWith(expect.objectContaining({
    propertyId: "123",
    currencySymbol: symbol,
    currentRange: { startIso: "2026-06-01", endIso: "2026-06-29" },
  }));
});

it("does not fetch or guess report currency if property metadata is unavailable", async () => {
  mocks.property.mockRejectedValue(new Error("Property access expired"));
  await expect(resolveWebsiteReportData(input)).rejects.toThrow("Property access expired");
  expect(mocks.report).not.toHaveBeenCalled();
});

it("keeps the offline CSV path independent of property metadata", async () => {
  await expect(resolveWebsiteReportData({ ...input, dataSource: "csv" })).rejects.toThrow("Upload a GA4 CSV");
  expect(mocks.token).not.toHaveBeenCalled();
  expect(mocks.property).not.toHaveBeenCalled();
});
