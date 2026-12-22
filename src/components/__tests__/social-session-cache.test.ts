import { afterEach, expect, it, vi } from "vitest";
import { clearSocialCache, socialFetch, warmSocialPerformance } from "../social/session-cache";
afterEach(() => {
  vi.unstubAllGlobals();
  clearSocialCache("a");
  clearSocialCache("b");
});
it("reuses reads for the same viewer and query, isolates viewers, and refreshes after invalidation", async () => {
  const fetcher = vi.fn(async () => Response.json({ value: 12 }));
  vi.stubGlobal("fetch", fetcher);
  const options = {
    method: "POST",
    body: JSON.stringify({ platform: "facebook", days: 30, force: false }),
  };
  await socialFetch("a", "/insights", options);
  await socialFetch("a", "/insights", options);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await socialFetch("b", "/insights", options);
  expect(fetcher).toHaveBeenCalledTimes(2);
  clearSocialCache("a", true);
  await socialFetch("a", "/insights", options);
  expect(fetcher).toHaveBeenCalledTimes(3);
});
it("does not cache a failed request or repopulate invalidated data from an older request", async () => {
  let resolve!: (response: Response) => void;
  const fetcher = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<Response>((done) => {
          resolve = done;
        }),
    )
    .mockResolvedValueOnce(Response.json({ error: "expired" }, { status: 401 }))
    .mockResolvedValue(Response.json({ value: 2 }));
  vi.stubGlobal("fetch", fetcher);
  const pending = socialFetch("a", "/insights");
  clearSocialCache("a");
  resolve(Response.json({ value: 1 }));
  await pending;
  expect((await socialFetch("a", "/insights")).status).toBe(401);
  expect(await (await socialFetch("a", "/insights")).json()).toEqual({
    value: 2,
  });
  expect(fetcher).toHaveBeenCalledTimes(3);
});
it("shares an in-flight warmup request with the visible dashboard",async()=>{let resolve!:(response:Response)=>void;const fetcher=vi.fn(()=>new Promise<Response>(r=>resolve=r));vi.stubGlobal("fetch",fetcher);const a=socialFetch("a","/warm-insights"),b=socialFetch("a","/warm-insights");expect(fetcher).toHaveBeenCalledTimes(1);resolve(Response.json({value:7}));expect(await (await a).json()).toEqual({value:7});expect(await (await b).json()).toEqual({value:7})});

it("prepares social overview and initial content before the dashboard opens",async()=>{
 const fetcher=vi.fn(async(url:string)=>Response.json(url==="/api/social/properties"?{connections:[{properties:[{id:"page",hasInstagram:false}]}]}:{fetchedAt:"2026-12-09T12:00:00Z"}));vi.stubGlobal("fetch",fetcher);
 await warmSocialPerformance("a",{days:7});await warmSocialPerformance("a",{days:7});
 expect(fetcher).toHaveBeenCalledTimes(3);
 await socialFetch("a","/api/social/properties/page/insights",{method:"POST",body:JSON.stringify({platform:"facebook",days:7,force:false})});
 expect(fetcher).toHaveBeenCalledTimes(3);
});

it("a forced update bypasses cached data and ordinary readers reuse its fresh result",async()=>{
 const fetcher=vi.fn().mockResolvedValueOnce(Response.json({value:1})).mockResolvedValueOnce(Response.json({value:2}));vi.stubGlobal("fetch",fetcher);
 const normal={method:"POST",body:JSON.stringify({force:false})},forced={method:"POST",body:JSON.stringify({force:true})};
 await socialFetch("a","/force-insights",normal);
 expect(await (await socialFetch("a","/force-insights",forced)).json()).toEqual({value:2});
 expect(await (await socialFetch("a","/force-insights",normal)).json()).toEqual({value:2});
 expect(fetcher).toHaveBeenCalledTimes(2);
});
it("a forced update does not join an older read or let its late response overwrite fresh data",async()=>{
 let old!:(r:Response)=>void;const fetcher=vi.fn().mockImplementationOnce(()=>new Promise<Response>(r=>{old=r;})).mockResolvedValueOnce(Response.json({value:2}));vi.stubGlobal("fetch",fetcher);
 const normal={method:"POST",body:JSON.stringify({force:false})},forced={method:"POST",body:JSON.stringify({force:true})};
 const pending=socialFetch("a","/race-insights",normal);
 expect(await (await socialFetch("a","/race-insights",forced)).json()).toEqual({value:2});
 old(Response.json({value:1}));await pending;
 expect(await (await socialFetch("a","/race-insights",normal)).json()).toEqual({value:2});expect(fetcher).toHaveBeenCalledTimes(2);
});

it("warms only the first Page and both of its platforms without repeating cached reads",async()=>{
 const fetcher=vi.fn(async(url:string)=>Response.json(url==="/api/social/properties"?{connections:[{properties:[{id:"both",hasInstagram:true},{id:"fb",hasInstagram:false}]}]}:{fetchedAt:"2026-12-09T12:00:00Z"}));
 vi.stubGlobal("fetch",fetcher);
 await warmSocialPerformance("a",{days:30});
 const posts=fetcher.mock.calls.filter(([url])=>url!=="/api/social/properties");
 expect(posts).toHaveLength(4);
 const bodies=fetcher.mock.calls.filter(([url])=>url!=="/api/social/properties").map(call=>JSON.parse(String((call as unknown as [string,RequestInit])[1].body)));
 expect(bodies.filter(b=>b.platform==="instagram")).toHaveLength(2);
 expect(bodies.every(b=>b.days===30&&b.force===false)).toBe(true);
 await warmSocialPerformance("a",{days:30});expect(fetcher).toHaveBeenCalledTimes(5);
});

it("times out stuck shared reads and lets the next attempt recover",async()=>{
 const controller=new AbortController();
 const timeout=vi.spyOn(AbortSignal,"timeout").mockReturnValue(controller.signal);
 const fetcher=vi.fn().mockImplementationOnce((_url,options)=>new Promise((_resolve,reject)=>options.signal.addEventListener("abort",()=>reject(Error("aborted"))))).mockResolvedValue(Response.json({ok:true}));
 vi.stubGlobal("fetch",fetcher);
 try {
  const pending=socialFetch("a","/stuck");
  controller.abort();
  await expect(pending).rejects.toThrow("too long");
  timeout.mockRestore();
  expect(await (await socialFetch("a","/stuck")).json()).toEqual({ok:true});
 }finally{timeout.mockRestore();}
});
