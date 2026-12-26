import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ record: vi.fn(), limit: vi.fn() }));
vi.mock("@/lib/rum/store", () => ({ recordBrowser: m.record }));
vi.mock("@/lib/usage-rate-limit", () => ({ requestAddress: () => "local", enforceRateLimit: m.limit }));
vi.mock("@/lib/app-base-url", () => ({ appBaseUrl: () => "https://nextreport.net" }));
import { POST } from "../public/performance/route";
const sample = { page: "pricing", device: "desktop", readings: { load: 123, INP: 76 }, check: true };
function post(body = JSON.stringify(sample), headers = {}) {
  return POST(new Request("https://nextreport.net/api/public/performance", {
    method: "POST", body, headers: { "content-type": "application/json", origin: "https://nextreport.net", ...headers },
  }));
}
beforeEach(() => { vi.resetAllMocks(); });
it("stores only allowed timings and returns no customer data", async () => {
  const res = await post();
  expect(res.status).toBe(204);
  expect(await res.text()).toBe("");
  expect(m.record).toHaveBeenCalledWith(sample);
  expect(m.limit).toHaveBeenCalledTimes(1);
});
it("rejects unknown fields, cross-site traffic, privacy opt outs and oversize streamed bodies", async () => {
  for (const headers of [{ origin: "https://another.test" }, { "sec-fetch-site": "cross-site" }, { "sec-gpc": "1" }, { dnt: "1" }]) {
    expect((await post(undefined, headers)).status).toBe(403);
  }
  expect((await post(undefined, { "content-type": "text/plain" })).status).toBe(415);
  expect((await post(undefined, { "content-length": "600" })).status).toBe(413);
  for (const body of ["{", "null", JSON.stringify({ ...sample, id: "private" }), " ".repeat(513) + JSON.stringify(sample)]) {
    expect((await post(body)).status).toBe(400);
  }
  expect(m.record).not.toHaveBeenCalled();
  expect(m.limit).not.toHaveBeenCalled();
});
it("honors throttling and does not echo storage errors", async () => {
  m.limit.mockResolvedValueOnce(new Response(null, { status: 429 }));
  expect((await post()).status).toBe(429);
  expect(m.record).not.toHaveBeenCalled();
  m.record.mockRejectedValueOnce(Error("sensitive"));
  const res = await post();
  expect(res.status).toBe(503);
  expect(await res.text()).toBe("");
});
