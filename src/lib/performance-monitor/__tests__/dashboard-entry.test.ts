import { afterEach, describe, expect, it, vi } from "vitest";
import { openMetaDashboard } from "../dashboard-entry";
const client = (id: string, days: number, customStart = "") => ({
  id,
  linked: true,
  comparison: { days, customStart, customEnd: customStart ? "2026-11-15" : "" },
});
afterEach(() => vi.unstubAllGlobals());
describe("Meta dashboard opening range", () => {
  it.each([
    client("selected", 7),
    client("selected", 15),
    client("selected", 30, "2026-11-01"),
    { ...client("selected", 7), linked: false },
  ])(
    "preserves saved dates without invalidating the snapshot (%j)",
    async (saved) => {
      const clients = [saved, client("other", 7)];
      const fetcher = vi.fn(async () => Response.json({ clients }));
      vi.stubGlobal("fetch", fetcher);
      const rows = await openMetaDashboard();
      expect(rows).toEqual(clients);
      expect(fetcher).toHaveBeenCalledExactlyOnceWith("/api/agency-overview", {
        cache: "no-store",
      });
    },
  );
  it.each(["", "missing", "ready"])(
    "does not write on the portfolio, missing client or ready 30-day settings (%s)",
    async (_id) => {
      const fetcher = vi.fn(async () =>
        Response.json({ clients: [client("ready", 30)] }),
      );
      vi.stubGlobal("fetch", fetcher);
      await openMetaDashboard();
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );
  it("surfaces a failed overview load", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ error: "Unable to load" }, { status: 503 }),
        ),
    );
    await expect(openMetaDashboard()).rejects.toThrow("Unable to load");
  });
});
it("starts a selected saved 30-day dashboard with seven days before loading its comparison", async () => {
  const saved = {
    ...client("selected", 30),
    performanceEnabled: true,
    performanceFresh: true,
  };
  const read = vi
    .fn()
    .mockResolvedValueOnce([saved])
    .mockResolvedValueOnce([{ ...saved, comparison: { days: 7 } }]);
  const post = vi.fn(async (_url: string, _options: RequestInit) =>
    Response.json({ ok: true }),
  );
  vi.stubGlobal("fetch", post);
  await openMetaDashboard("selected", { days: 7 }, read);
  expect(post.mock.calls.map((c) => JSON.parse(String(c[1].body)))).toEqual([
    { action: "comparison", days: 7 },
    { action: "check" },
  ]);
  expect(read).toHaveBeenLastCalledWith(true);
});
it("does not run provider work again when returning to the loaded seven-day dashboard", async () => {
  const saved = {
    ...client("selected", 7),
    performanceEnabled: true,
    performanceFresh: false,
  };
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  await openMetaDashboard(
    "selected",
    { days: 7 },
    async () => [saved] as never,
    false,
  );
  expect(fetcher).not.toHaveBeenCalled();
});
it("checks the selected account once on entry even when a saved comparison is fresh",async()=>{
 const saved={...client("selected",7),performanceEnabled:true,performanceFresh:true};
 const post=vi.fn(async(_url:string,_options:RequestInit)=>Response.json({snapshot:{checkedAt:"now"}}));vi.stubGlobal("fetch",post);
 await openMetaDashboard("selected",{days:7},async()=>[saved]as never);
 expect(post).toHaveBeenCalledTimes(1);expect(JSON.parse(String(post.mock.calls[0][1].body))).toEqual({action:"check"});
});
it("does not mistake a cooldown with stale data for a completed update",async()=>{
 vi.stubGlobal("fetch",vi.fn(async()=>Response.json({error:"recent attempt"},{status:429})));
 const saved={...client("selected",7),performanceEnabled:true,performanceFresh:false,performanceRefreshing:false};
 await expect(openMetaDashboard("selected",{days:7},async()=>[saved]as never)).rejects.toThrow("not complete");
});
