import { afterEach, beforeEach, expect, it, vi } from "vitest";

class Script extends EventTarget {
  src = "";
  async = false;
  remove() { scripts = scripts.filter((script) => script !== this); }
}
let scripts: Script[];
let sdk: { Razorpay?: unknown };
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  scripts = [];
  sdk = {};
  vi.stubGlobal("window", sdk);
  vi.stubGlobal("document", {
    querySelector: () => scripts[0] ?? null,
    createElement: () => new Script(),
    body: { appendChild: (script: Script) => scripts.push(script) },
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
it("shares concurrent loads, validates the SDK and reuses it after success", async () => {
  const { loadRazorpayCheckout: load } = await import("../razorpay-checkout");
  const first = load();
  expect(load()).toBe(first);
  expect(scripts).toHaveLength(1);
  sdk.Razorpay = function Checkout() {};
  scripts[0].dispatchEvent(new Event("load"));
  expect(await first).toBe(true);
  expect(await load()).toBe(true);
  expect(scripts).toHaveLength(1);
});
it.each(["error", "load"])("can download again after a %s event without an available SDK", async (event) => {
  const { loadRazorpayCheckout: load } = await import("../razorpay-checkout");
  const first = load();
  scripts[0].dispatchEvent(new Event(event));
  expect(await first).toBe(false);
  expect(scripts).toHaveLength(0);
  const retry = load();
  sdk.Razorpay = function Checkout() {};
  scripts[0].dispatchEvent(new Event("load"));
  expect(await retry).toBe(true);
});
it("times out a stalled download, ignores its late event, and permits retry", async () => {
  const { loadRazorpayCheckout: load, CHECKOUT_LOAD_TIMEOUT_MS } = await import("../razorpay-checkout");
  const first = load();
  const stale = scripts[0];
  await vi.advanceTimersByTimeAsync(CHECKOUT_LOAD_TIMEOUT_MS);
  expect(await first).toBe(false);
  const retry = load();
  stale.dispatchEvent(new Event("load"));
  expect(scripts).toHaveLength(1);
  sdk.Razorpay = function Checkout() {};
  scripts[0].dispatchEvent(new Event("load"));
  expect(await retry).toBe(true);
});
it("does not delete an existing third-party tag that has already failed", async () => {
  const existing = new Script(); scripts.push(existing);
  const { loadRazorpayCheckout: load, CHECKOUT_LOAD_TIMEOUT_MS } = await import("../razorpay-checkout");
  const first = load();
  await vi.advanceTimersByTimeAsync(CHECKOUT_LOAD_TIMEOUT_MS);
  expect(await first).toBe(false);
  expect(scripts).toEqual([existing]);
  const retry = load();
  expect(scripts).toHaveLength(2);
  sdk.Razorpay = function Checkout() {};
  scripts[1].dispatchEvent(new Event("load"));
  expect(await retry).toBe(true);
});
