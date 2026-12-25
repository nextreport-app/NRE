import { createRequire } from "node:module";
import { expect, it } from "vitest";
import type { AxiosStatic, InternalAxiosRequestConfig } from "axios";

it("keeps the installed Razorpay SDK's request contract with its patched Axios transport", async () => {
  const localRequire = createRequire(import.meta.url);
  const SDK = localRequire("razorpay") as typeof import("razorpay");
  const axios = localRequire("axios") as AxiosStatic;
  const original = axios.defaults.adapter;
  const requests: InternalAxiosRequestConfig[] = [];
  axios.defaults.adapter = async config => {
    requests.push(config);
    return { data: { id: "synthetic-resource" }, status: 200, statusText: "OK", headers: {}, config };
  };
  try {
    const sdk = new SDK({ key_id: "synthetic-key", key_secret: "synthetic-secret" });
    await sdk.orders.create({ amount: 79900, currency: "INR", receipt: "local-only", notes: { userId: "synthetic-owner" } });
    await sdk.payments.fetch("pay_local");
    await sdk.subscriptions.fetch("sub_local");
    await sdk.subscriptions.cancel("sub_local", false);
    expect(requests).toHaveLength(4);
    expect(requests.map(request => request.method)).toEqual(["post", "get", "get", "post"]);
    expect(requests.every(request => new URL(request.url!, request.baseURL).origin === "https://api.razorpay.com")).toBe(true);
    expect(JSON.parse(String(requests[0].data))).toMatchObject({ amount: 79900, currency: "INR", notes: { userId: "synthetic-owner" } });
    expect(requests[1].url).toContain("/payments/pay_local");
    expect(requests[2].url).toContain("/subscriptions/sub_local");
    expect(requests[3].url).toContain("/subscriptions/sub_local/cancel");
    expect(String(requests[3].data)).not.toContain("cancel_at_cycle_end");
  } finally { axios.defaults.adapter = original; }
});
