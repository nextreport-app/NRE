import { afterEach, expect, it, vi } from "vitest";
import { fetchMetaAdAccounts } from "../meta-api";
import { listGa4Properties } from "../ga4-api";

afterEach(() => vi.unstubAllGlobals());

function pages(...responses: unknown[]) {
  const fetchMock = vi.fn();
  for (const data of responses) fetchMock.mockResolvedValueOnce(Response.json(data));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

it("shows one choice per Meta account across overlapping pages", async () => {
  const row = { id: "act_123", name: "Agency" };
  pages(
    { data: [row], paging: { next: "https://graph.facebook.com/v26.0/me/adaccounts?after=test" } },
    { data: [row, { id: "act_456", name: "Agency" }] },
  );
  expect((await fetchMetaAdAccounts("test")).map(a => a.id)).toEqual(["act_123", "act_456"]);
});

it("distinguishes a missing Meta list from a valid empty result", async () => {
  pages({}, { data: [] });
  await expect(fetchMetaAdAccounts("test")).rejects.toThrow(/incomplete/i);
  await expect(fetchMetaAdAccounts("test")).resolves.toEqual([]);
});

it("stops a repeated GA4 page token before a third request", async () => {
  const page = { nextPageToken: "repeat" };
  const calls = pages(page, page, {});
  await expect(listGa4Properties("test")).rejects.toThrow(/retry/i);
  expect(calls).toHaveBeenCalledTimes(2);
});

it("lists GA4 properties once by exact resource ID across pages", async () => {
  const row = { property: "properties/123", displayName: "Example" };
  pages(
    { accountSummaries: [{ propertySummaries: [row] }], nextPageToken: "next" },
    { accountSummaries: [{ propertySummaries: [row, { property: "properties/2bad" }, { ...row, property: "properties/456" }] }] },
  );
  expect((await listGa4Properties("test")).map(p => p.propertyId)).toEqual(["123", "456"]);
});
