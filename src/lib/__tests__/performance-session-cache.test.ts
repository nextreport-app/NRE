import { afterEach, expect, it, vi } from "vitest";
import {
  readPerformanceSession,
  seedPerformanceSession,
  clearPerformanceSession,
  attemptPerformanceOnce,
  peekPerformanceValue,
  storePerformanceValue,
} from "../performance-session-cache";
afterEach(() => {
  clearPerformanceSession("one");
  clearPerformanceSession("two");
  vi.unstubAllGlobals();
});
it("reuses a loaded result on tab return, isolates owners and supports explicit updating", async () => {
  const fetcher = vi.fn(async () =>
    Response.json({ value: fetcher.mock.calls.length }),
  );
  vi.stubGlobal("fetch", fetcher);
  expect(await readPerformanceSession("one", "/overview")).toEqual({
    value: 1,
  });
  expect(await readPerformanceSession("one", "/overview")).toEqual({
    value: 1,
  });
  expect(await readPerformanceSession("two", "/overview")).toEqual({
    value: 2,
  });
  expect(await readPerformanceSession("one", "/overview", true)).toEqual({
    value: 3,
  });
  expect(await readPerformanceSession("one", "/overview")).toEqual({
    value: 3,
  });
  expect(fetcher).toHaveBeenCalledTimes(3);
});
it("deduplicates overlapping reads and does not cache failures", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ error: "offline" }, { status: 503 }))
    .mockResolvedValue(Response.json({ value: 7 }));
  vi.stubGlobal("fetch", fetcher);
  await expect(readPerformanceSession("one", "/overview")).rejects.toThrow(
    "offline",
  );
  const [a, b] = await Promise.all([
    readPerformanceSession("one", "/overview"),
    readPerformanceSession("one", "/overview"),
  ]);
  expect(a).toEqual(b);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it("does not overwrite an explicit update with an earlier response", async () => {
  let resolve!: (r: Response) => void;
  const fetcher = vi
    .fn()
    .mockImplementationOnce(() => new Promise((r) => (resolve = r)))
    .mockResolvedValue(Response.json({ value: "updated" }));
  vi.stubGlobal("fetch", fetcher);
  const old = readPerformanceSession("one", "/overview");
  await readPerformanceSession("one", "/overview", true);
  resolve(Response.json({ value: "old" }));
  await old;
  expect(await readPerformanceSession("one", "/overview")).toEqual({
    value: "updated",
  });
});
it("runs the initial provider update once per owner, client and period", async () => {
  const run = vi.fn(async () => {});
  attemptPerformanceOnce("one", "ga4:client:7", run);
  attemptPerformanceOnce("one", "ga4:client:7", run);
  attemptPerformanceOnce("two", "ga4:client:7", run);
  attemptPerformanceOnce("one", "ga4:other:7", run);
  expect(run).toHaveBeenCalledTimes(3);
});

it("scopes validated analysis values and removes them on invalidation", () => {
  storePerformanceValue("one", "analysis:client:7", { days: 7 });
  expect(peekPerformanceValue("two", "analysis:client:7")).toBeUndefined();
  expect(peekPerformanceValue("one", "analysis:client:7")).toEqual({ days: 7 });
  clearPerformanceSession("one");
  expect(peekPerformanceValue("one", "analysis:client:7")).toBeUndefined();
});
it("reuses server data for the mounted owner and preserves an in-flight refresh", async () => {
  const fetcher = vi.fn(async () => Response.json({ value: 2 }));
  vi.stubGlobal("fetch", fetcher);
  seedPerformanceSession("one", "/website", { value: 1 });
  expect(await readPerformanceSession("one", "/website")).toEqual({ value: 1 });
  expect(fetcher).not.toHaveBeenCalled();
  expect(await readPerformanceSession("two", "/website")).toEqual({ value: 2 });
  const update = readPerformanceSession("one", "/website", true);
  seedPerformanceSession("one", "/website", { value: 0 });
  expect(await readPerformanceSession("one", "/website")).toEqual({ value: 1 });
  await update;
  expect(await readPerformanceSession("one", "/website")).toEqual({ value: 2 });
  expect(fetcher).toHaveBeenCalledTimes(2);
});
