import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { copyReportLink, reportLinkStatus } from "../report-link-copy";

const writeText = vi.fn<(url: string) => Promise<void>>();

beforeEach(() => {
  vi.useFakeTimers();
  writeText.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
});
afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("marks only the latest row when switching between two reports", async () => {
  await copyReportLink("search", "first");
  expect(reportLinkStatus("search")).toBe("copied");
  await copyReportLink("analytics", "second");
  expect(writeText.mock.calls).toEqual([
    ["https://nextreport.net/r/first"],
    ["https://nextreport.net/r/second"],
  ]);
  expect(reportLinkStatus("search")).toBeNull();
  expect(reportLinkStatus("analytics")).toBe("copied");
});

it("gives a repeated copy a full feedback interval, then restores Copy", async () => {
  await copyReportLink("a", "one");
  vi.advanceTimersByTime(1800);
  await copyReportLink("a", "one");
  vi.advanceTimersByTime(250);
  expect(reportLinkStatus("a")).toBe("copied");
  vi.advanceTimersByTime(1750);
  expect(reportLinkStatus("a")).toBeNull();
});

it("removes stale success when a write fails and clears the error on retry", async () => {
  await copyReportLink("a", "one");
  writeText.mockRejectedValueOnce(new Error("permission denied"));
  await copyReportLink("a", "one");
  expect(reportLinkStatus("a")).toBe("failed");
  await copyReportLink("a", "one");
  expect(reportLinkStatus("a")).toBe("copied");
});

it("handles an unavailable clipboard without claiming success", async () => {
  vi.stubGlobal("navigator", {});
  await copyReportLink("b", "two");
  expect(reportLinkStatus("b")).toBe("failed");
  expect(reportLinkStatus("a")).toBeNull();
});

it("ignores a late completion from a different row", async () => {
  let finish!: () => void;
  writeText.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));
  const first = copyReportLink("a", "one");
  await copyReportLink("b", "two");
  finish();
  await first;
  expect(reportLinkStatus("b")).toBe("copied");
  expect(reportLinkStatus("a")).toBeNull();
});
