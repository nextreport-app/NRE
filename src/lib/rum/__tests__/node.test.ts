import { expect, it, vi } from "vitest";
vi.mock("../store", () => ({ persist: vi.fn(), receivingRelease: "test" }));
import { classifyRequest } from "../node";

it("distinguishes page, in-app, read and update durations without persisting paths", () => {
  const route = (url: string, headers = {}, method = "GET") => classifyRequest({ method, url, headers });
  expect(route("/pricing?anything=private")).toEqual({ page: "pricing", metric: "document", device: "desktop", check: false });
  expect(route("/performance/google-analytics?client=private", { rsc: "1", "sec-ch-ua-mobile": "?1" })).toEqual(
    { page: "ga4", device: "mobile", check: false, metric: "route" });
  expect(route("/api/website-overview?clientId=private", { "user-agent": "Mobile HeadlessChrome/1" })).toEqual(
    { page: "ga4", device: "mobile", check: true, metric: "overview" });
  expect(route("/api/clients/private/website-overview", {}, "POST")).toEqual(
    { page: "ga4", device: "desktop", check: false, metric: "update" });
  expect(route("/performance/google-analytics?client=private&speedCheck=1")).toMatchObject({ page: "ga4", check: true });
  expect(route("/pricing", { purpose: "prefetch" })).toBeNull();
  expect(route("/pricing", { "next-router-prefetch": "1" })).toBeNull();
  expect(route("/api/public/performance", {}, "POST")).toBeNull();
  expect(route("/r/private")).toBeNull();
  expect(route("/admin")).toBeNull();
});
