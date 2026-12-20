import { beforeEach, expect, it, vi } from "vitest";
const jobs = vi.hoisted(() => ({
  meta: vi.fn(),
  budget: vi.fn(),
  range: vi.fn(),
  sections: vi.fn(),
}));
vi.mock("../performance-jobs", () => ({
  loadMetaRange: jobs.meta,
  loadMetaBudget: jobs.budget,
  loadPerformanceRange: jobs.range,
}));
vi.mock("../meta-section-preparation", () => ({
  prepareMetaSections: jobs.sections,
}));
import { preparePerformanceDefaults } from "../prepare-performance-defaults";
beforeEach(() => {
  vi.resetAllMocks();
  jobs.meta.mockResolvedValue([]);
});
it("prepares connected Meta sources only and leaves deferred Google sources untouched", async () => {
  await preparePerformanceDefaults("owner", [
    { id: "meta", accountName: "M", metaAdAccountId: "act_1" },
    {
      id: "google",
      accountName: "G",
      ga4PropertyId: "123",
      gscSiteUrl: "https://example.com",
    },
    { id: "none", accountName: "N" },
  ]);
  expect(jobs.meta).toHaveBeenCalledExactlyOnceWith(
    "owner",
    "meta",
    { days: 7 },
    false,
    true,
  );
  expect(jobs.budget).toHaveBeenCalledExactlyOnceWith("owner", "meta");
  expect(jobs.sections).toHaveBeenCalledExactlyOnceWith("owner", "meta", []);
  expect(jobs.range).not.toHaveBeenCalled();
});
it("one unavailable provider does not prevent other accounts from preparing", async () => {
  jobs.meta.mockRejectedValueOnce(Error("Reconnect"));
  await expect(
    preparePerformanceDefaults("owner", [
      { id: "bad", accountName: "B", metaAdAccountId: "act_1" },
      { id: "good", accountName: "G", metaAdAccountId: "act_2", ga4PropertyId: "123" },
    ]),
  ).resolves.toBeUndefined();
  expect(jobs.range).not.toHaveBeenCalled();
  expect(jobs.sections).toHaveBeenCalledExactlyOnceWith("owner", "good", []);
});
