import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { providerSession, providerFields, providerRecords } from "../provider";
const token = "SECRET_PRIVATE_TOKEN",
  deadline = () => Date.now() + 120000;
let fetcher: ReturnType<typeof vi.fn>;
const response = (raw: unknown, status = 200) =>
  new Response(JSON.stringify(raw), {
    status,
    headers: { "Content-Type": "application/json" },
  });
beforeEach(() => {
  fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => vi.unstubAllGlobals());
it("reads HubSpot contacts/selected properties with bearer auth, no URLs or writes carrying credentials", async () => {
  const session = await providerSession(
    { provider: "hubspot", token },
    deadline(),
  );
  fetcher.mockResolvedValue(
    response({
      results: [
        {
          id: "1",
          createdAt: "2026-11-01T12:00Z",
          properties: {
            campaign_id: "123",
            email: "not-requested@example.test",
          },
        },
      ],
    }),
  );
  const rows = await providerRecords(session, ["campaign_id"], deadline());
  expect(rows).toEqual([
    { id: "1", created: "2026-11-01T12:00Z", values: { campaign_id: "123" } },
  ]);
  const [url, options] = fetcher.mock.calls[0];
  expect(String(url)).toContain("api.hubapi.com/crm/v3/objects/contacts");
  expect(String(url)).not.toContain(token);
  expect(options).toMatchObject({
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
    redirect: "error",
    cache: "no-store",
  });
  expect(JSON.stringify(rows)).not.toContain("not-requested");
});
it("reconstructs HubSpot cursors on the fixed endpoint and rejects repeats", async () => {
  const session = await providerSession(
    { provider: "hubspot", token },
    deadline(),
  );
  fetcher.mockImplementation(() =>
    Promise.resolve(
      response({
        results: [{ id: "1", createdAt: "2026-11-01T12:00Z", properties: {} }],
        paging: { next: { after: "loop", link: "https://evil.test" } },
      }),
    ),
  );
  await expect(providerRecords(session, [], deadline())).rejects.toThrow(
    "incomplete",
  );
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(String(fetcher.mock.calls[1][0])).toContain("api.hubapi.com");
});
it("refreshes Zoho tokens only at the fixed data-center token endpoint and includes converted leads", async () => {
  fetcher
    .mockResolvedValueOnce(
      response({
        access_token: "ZOHO_ACCESS",
        api_domain: "https://evil.test",
      }),
    )
    .mockResolvedValueOnce(
      response({
        data: [{ id: "7", Created_Time: "2026-11-01T12:00Z", Stage: "Won" }],
        info: { more_records: false },
      }),
    );
  const session = await providerSession(
    {
      provider: "zoho",
      region: "in",
      clientId: "client-id",
      clientSecret: "CLIENT_SECRET",
      refreshToken: "REFRESH_TOKEN",
    },
    deadline(),
  );
  expect(session.host).toBe("www.zohoapis.in");
  expect(String(fetcher.mock.calls[0][0])).toBe(
    "https://accounts.zoho.in/oauth/v2/token",
  );
  expect(String(fetcher.mock.calls[0][0])).not.toContain("REFRESH");
  expect(fetcher.mock.calls[0][1].method).toBe("POST");
  expect(fetcher.mock.calls[0][1].body).toContain("grant_type=refresh_token");
  expect(
    (await providerRecords(session, ["Stage"], deadline()))[0].values.Stage,
  ).toBe("Won");
  expect(String(fetcher.mock.calls[1][0])).toContain("converted=both");
  expect(fetcher.mock.calls[1][1].headers.Authorization).toBe(
    "Zoho-oauthtoken ZOHO_ACCESS",
  );
});
it("reads GHL location contacts and custom fields without returning unrelated contact details", async () => {
  const session = await providerSession(
    { provider: "ghl", token, locationId: "location-1" },
    deadline(),
  );
  fetcher.mockResolvedValue(
    response({
      contacts: [
        {
          id: "c1",
          locationId: "location-1",
          dateAdded: "2026-11-01T12:00Z",
          email: "hidden@example.test",
          customFields: [{ id: "field1", value: "123" }],
        },
      ],
      meta: { total: 1 },
    }),
  );
  expect(await providerRecords(session, ["field1"], deadline())).toEqual([
    { id: "c1", created: "2026-11-01T12:00Z", values: { field1: "123" } },
  ]);
  expect(String(fetcher.mock.calls[0][0])).toContain("locationId=location-1");
  expect(fetcher.mock.calls[0][1].headers.Version).toBe("2021-07-28");
});
it("rejects GHL pagination redirects and rows from another location", async () => {
  const session = await providerSession(
    { provider: "ghl", token, locationId: "location-1" },
    deadline(),
  );
  fetcher.mockResolvedValue(
    response({
      contacts: [],
      meta: { nextPageUrl: "https://evil.test/?startAfter=1&startAfterId=x" },
    }),
  );
  await expect(providerRecords(session, [], deadline())).rejects.toThrow(
    "incomplete",
  );
  fetcher.mockResolvedValue(
    response({
      contacts: [{ id: "x", locationId: "other", dateAdded: "2026-11-01" }],
      meta: { total: 1 },
    }),
  );
  await expect(providerRecords(session, [], deadline())).rejects.toThrow(
    "incomplete",
  );
});
it("maps property catalogs, includes an explicit blank stage and does not infer lifecycle meanings", async () => {
  const session = await providerSession(
    { provider: "hubspot", token },
    deadline(),
  );
  fetcher.mockResolvedValue(
    response({
      results: [
        {
          name: "stage",
          label: "Lifecycle",
          type: "enumeration",
          fieldType: "select",
          options: [{ value: "customer", label: "Customer" }],
        },
      ],
    }),
  );
  const fields = await providerFields(session, deadline());
  expect(fields.find((f) => f.id === "stage")).toMatchObject({
    kind: "enum",
    options: [
      { value: "customer", label: "Customer" },
      {
        value: "__crm_no_stage",
        label: "No current stage (use milestone history)",
      },
    ],
  });
});
it("sanitizes provider errors and oversized responses without echoing tokens or contact data", async () => {
  const session = await providerSession(
    { provider: "hubspot", token },
    deadline(),
  );
  fetcher.mockResolvedValue(
    response({ message: "SECRET_PRIVATE_TOKEN personal@example.test" }, 401),
  );
  await expect(providerRecords(session, [], deadline())).rejects.toThrow(
    "credentials",
  );
  fetcher.mockResolvedValue(new Response("x".repeat(4 * 1024 * 1024 + 1)));
  await expect(providerRecords(session, [], deadline())).rejects.toThrow(
    "response-size",
  );
});
it("rejects incomplete Zoho/GHL pagination rather than presenting a partial sync", async () => {
  const zoho = {
    credentials: {
      provider: "zoho" as const,
      region: "us" as const,
      clientId: "client-id",
      clientSecret: "CLIENT_SECRET",
      refreshToken: "REFRESH_TOKEN",
    },
    token: "a",
    host: "www.zohoapis.com",
  };
  fetcher.mockResolvedValue(
    response({ data: [{ id: "1", Created_Time: "2026-11-01" }] }),
  );
  await expect(providerRecords(zoho, [], deadline())).rejects.toThrow(
    "incomplete",
  );
  const ghl = await providerSession(
    { provider: "ghl", token, locationId: "loc" },
    deadline(),
  );
  fetcher.mockResolvedValue(response({ contacts: [], meta: { total: 100 } }));
  await expect(providerRecords(ghl, [], deadline())).rejects.toThrow(
    "incomplete",
  );
});
