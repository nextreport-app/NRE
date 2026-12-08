import { describe, expect, it } from "vitest";
import type { OverviewRow } from "../../agency-overview";
import {
  refreshableChecks,
  REFRESH_INTERVAL_MS,
  MANUAL_REFRESH_COOLDOWN_MS,
} from "../refresh-queue";
const now = Date.parse("2026-11-24T12:00:00Z");
function row(overrides: Partial<OverviewRow> = {}): OverviewRow {
  return {
    id: "one",
    name: "Client",
    linked: true,
    performanceEnabled: true,
    budgetEnabled: true,
    performanceFresh: true,
    budgetFresh: true,
    comparison: { days: 7 },
    performance: {
      checkedAt: new Date(now - REFRESH_INTERVAL_MS).toISOString(),
    },
    budget: { checkedAt: new Date(now - REFRESH_INTERVAL_MS).toISOString() },
    ...overrides,
  } as OverviewRow;
}
describe("visible-screen refresh planner", () => {
  it("refreshes eligible snapshots hourly even within the daily freshness window", () => {
    expect(
      refreshableChecks(
        [row({ performanceFresh: true, budgetFresh: true })],
        now,
        new Map(),
      ),
    ).toHaveLength(2);
    expect(refreshableChecks([row()], now - 1, new Map())).toEqual([]);
  });
  it("keeps automatic checks hourly while allowing explicit refresh after five minutes", () => {
    expect(REFRESH_INTERVAL_MS).toBe(60 * 60 * 1000);
    expect(MANUAL_REFRESH_COOLDOWN_MS).toBe(5 * 60 * 1000);
    const attempts = new Map([
      ["one:performance-monitor", now],
      ["one:budget-monitor", now],
    ]);
    expect(refreshableChecks([row()], now + 5 * 60 * 1000, attempts)).toEqual(
      [],
    );
    expect(refreshableChecks([row()], now + 59 * 60 * 1000, attempts)).toEqual(
      [],
    );
    expect(
      refreshableChecks([row()], now + 5 * 60 * 1000 - 1, attempts, "", true),
    ).toEqual([]);
    expect(
      refreshableChecks([row()], now + 5 * 60 * 1000, attempts, "", true),
    ).toHaveLength(2);
    expect(
      refreshableChecks([row()], now + 60 * 60 * 1000, attempts),
    ).toHaveLength(2);
  });
  it("checks a stale new-day snapshot after five minutes without retrying failed attempts repeatedly", () => {
    const stale = row({
      performanceFresh: false,
      budgetFresh: false,
      performance: {
        checkedAt: new Date(now - 10 * 60000).toISOString(),
      } as OverviewRow["performance"],
      budget: {
        checkedAt: new Date(now - 10 * 60000).toISOString(),
      } as OverviewRow["budget"],
    });
    expect(refreshableChecks([stale], now, new Map())).toHaveLength(2);
    expect(
      refreshableChecks(
        [stale],
        now,
        new Map([
          ["one:performance-monitor", now],
          ["one:budget-monitor", now],
        ]),
      ),
    ).toEqual([]);
  });
  it("never enables monitoring or checks an unlinked account", () => {
    expect(
      refreshableChecks(
        [
          row({ linked: false }),
          row({ performanceEnabled: false, budgetEnabled: false }),
        ],
        now,
        new Map(),
      ),
    ).toEqual([]);
  });
  it("keeps fresh custom comparisons manual, refreshes stale ones, and respects scope", () => {
    const custom = row({
      comparison: {
        days: 7,
        customStart: "2026-11-01",
        customEnd: "2026-11-07",
      },
    });
    expect(
      refreshableChecks([custom], now, new Map()).map((j) => j.kind),
    ).toEqual(["budget-monitor"]);
    expect(
      refreshableChecks(
        [{ ...custom, performanceFresh: false }],
        now,
        new Map(),
      ).map((j) => j.kind),
    ).toEqual(["performance-monitor", "budget-monitor"]);
    expect(
      refreshableChecks([custom], now, new Map(), "one", true),
    ).toHaveLength(2);
    expect(refreshableChecks([row()], now, new Map(), "another", true)).toEqual(
      [],
    );
  });
  it("backs off failed attempts and uses the more recent snapshot or attempt", () => {
    const attempts = new Map([["one:performance-monitor", now]]);
    expect(
      refreshableChecks([row()], now, attempts).map((j) => j.kind),
    ).toEqual(["budget-monitor"]);
    attempts.set("one:budget-monitor", now);
    expect(refreshableChecks([row()], now, attempts, "", true)).toEqual([]);
    expect(
      refreshableChecks([row()], now + REFRESH_INTERVAL_MS, attempts),
    ).toHaveLength(2);
  });
});
