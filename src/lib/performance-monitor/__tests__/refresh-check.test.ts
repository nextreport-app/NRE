import { afterEach, describe, expect, it, vi } from "vitest";
import type { OverviewRow } from "../../agency-overview";
import { refreshPortfolioCheck } from "../refresh-check";
const job = {
  id: "client",
  name: "Client",
  kind: "performance-monitor" as const,
};
const row = (values: Partial<OverviewRow>) => [
  { id: "client", ...values } as OverviewRow,
];
afterEach(() => vi.unstubAllGlobals());
describe("portfolio refresh completion", () => {
  it("waits for another worker rather than reporting a busy response as complete", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(Response.json({ error: "Busy" }, { status: 429 })),
    );
    const read = vi
      .fn()
      .mockResolvedValueOnce(
        row({ performanceRefreshing: true, performanceFresh: false }),
      )
      .mockResolvedValueOnce(
        row({ performanceRefreshing: false, performanceFresh: true }),
      );
    const pause = vi.fn().mockResolvedValue(undefined);
    await refreshPortfolioCheck(job, () => false, read, pause);
    expect(read).toHaveBeenCalledTimes(2);
    expect(pause).toHaveBeenCalledTimes(1);
  });
  it("reports stale cooldown data as unsuccessful instead of silently completing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({}, { status: 429 })),
    );
    await expect(
      refreshPortfolioCheck(
        job,
        () => false,
        async () => row({ performanceFresh: false }),
      ),
    ).rejects.toThrow("did not produce current data");
  });
  it("surfaces a provider failure after the other worker finishes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({}, { status: 429 })),
    );
    await expect(
      refreshPortfolioCheck(
        job,
        () => false,
        async () =>
          row({
            performance: {
              error: "Reconnect Meta",
            } as OverviewRow["performance"],
          }),
      ),
    ).rejects.toThrow("Reconnect Meta");
  });
  it("checks budget completion independently of fresh performance", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({}, { status: 429 })),
    );
    await expect(
      refreshPortfolioCheck(
        { ...job, kind: "budget-monitor" },
        () => false,
        async () => row({ performanceFresh: true, budgetFresh: false }),
      ),
    ).rejects.toThrow("did not produce current data");
  });
  it("honors cancellation without waiting indefinitely", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({}, { status: 429 })),
    );
    const read = vi.fn();
    await refreshPortfolioCheck(job, () => true, read);
    expect(read).not.toHaveBeenCalled();
  });
  it("does not disguise a failed normal response as a successful refresh", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ snapshot: { error: "Account settings changed" } }),
        ),
    );
    await expect(
      refreshPortfolioCheck(job, () => false, vi.fn()),
    ).rejects.toThrow("Account settings changed");
  });
});
