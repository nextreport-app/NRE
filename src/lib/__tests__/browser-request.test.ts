import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchWithTimeout, requestErrorMessage } from "../browser-request";

afterEach(() => vi.unstubAllGlobals());
describe("bounded browser requests", () => {
  it("aborts a stalled operation once without automatically retrying it", async () => {
    const fetcher = vi.fn((_url, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init.signal!.addEventListener("abort", () => reject(init.signal!.reason), { once: true });
    }));
    vi.stubGlobal("fetch", fetcher);
    await expect(fetchWithTimeout("/api/test", { method: "POST" }, 5)).rejects.toMatchObject({ name: "TimeoutError" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("keeps a caller's cancel signal and its reason", async () => {
    const caller = new AbortController();
    const fetcher = vi.fn((_url, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init.signal!.addEventListener("abort", () => reject(init.signal!.reason), { once: true });
    }));
    vi.stubGlobal("fetch", fetcher);
    const request = fetchWithTimeout("/api/test", { signal: caller.signal });
    caller.abort();
    await expect(request).rejects.toMatchObject({ name: "AbortError" });
  });
  it("shows readable timeout and network errors while retaining API errors", () => {
    expect(requestErrorMessage(new DOMException("timeout", "TimeoutError"), "fallback")).toContain("taking longer");
    expect(requestErrorMessage(new TypeError("Failed to fetch"), "Check your connection.")).toBe("Check your connection.");
    expect(requestErrorMessage(Error("Review recipients."), "fallback")).toBe("Review recipients.");
  });
});
