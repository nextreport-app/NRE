import { beforeEach, afterEach, it, expect, vi } from "vitest";
import {
  requireLeadPermissions,
  leadCampaigns,
  leadScope,
  leadForms,
  leadSource,
  leadPage,
  exportLeads,
} from "../graph";
const token = "SECRET_USER_TOKEN",
  pageToken = "SECRET_PAGE_TOKEN",
  deadline = () => Date.now() + 110000;
const scope = {
  campaign: { id: "10", name: "Campaign A" },
  ads: new Map([["20", "Ad A"]]),
  pages: new Map([["30", { name: "Page A", token: pageToken }]]),
};
const row = {
  id: "60",
  created_time: "2026-11-15T12:00:00+0000",
  ad_id: "20",
  campaign_id: "10",
  form_id: "40",
  is_organic: false,
  field_data: [
    { name: "full_name", values: ["Example Person"] },
    { name: "email", values: ["example@example.test"] },
  ],
};
let fetcher: ReturnType<typeof vi.fn>;
function response(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
beforeEach(() => {
  vi.stubEnv("META_APP_SECRET", "test-secret");
  fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("requires actual granted permissions instead of trusting a reconnect", async () => {
  fetcher.mockResolvedValue(
    response({ data: [{ permission: "leads_retrieval", status: "declined" }] }),
  );
  await expect(requireLeadPermissions(token, deadline())).rejects.toMatchObject(
    { status: 403 },
  );
});
it("reads only lead-objective campaigns from the linked account", async () => {
  fetcher.mockResolvedValue(
    response({
      data: [
        { id: "10", name: "A", objective: "OUTCOME_LEADS" },
        { id: "11", name: "B", objective: "OUTCOME_SALES" },
      ],
    }),
  );
  expect(await leadCampaigns("1", token, deadline())).toEqual([
    { id: "10", name: "A" },
  ]);
  const [url, options] = fetcher.mock.calls[0];
  expect(String(url)).toContain("/act_1/campaigns");
  expect(String(url)).not.toContain(token);
  expect(options.headers.Authorization).toBe(`Bearer ${token}`);
  expect(options.redirect).toBe("error");
  expect(options.cache).toBe("no-store");
});
it("does not follow pagination URLs or send credentials to them", async () => {
  fetcher
    .mockResolvedValueOnce(
      response({
        data: [{ id: "10", objective: "LEAD_GENERATION" }],
        paging: {
          next: "https://evil.test/?access_token=EXFIL",
          cursors: { after: "cursor1" },
        },
      }),
    )
    .mockResolvedValueOnce(response({ data: [] }));
  await leadCampaigns("1", token, deadline());
  expect(String(fetcher.mock.calls[1][0])).toContain(
    "graph.facebook.com/v26.0/act_1/campaigns",
  );
  expect(String(fetcher.mock.calls[1][0])).toContain("after=cursor1");
  expect(String(fetcher.mock.calls[1][0])).not.toContain("evil");
});
it("rejects invalid and repeated cursors instead of looping", async () => {
  fetcher.mockImplementation(() =>
    Promise.resolve(
      response({
        data: [],
        paging: {
          next: "https://graph.facebook.com",
          cursors: { after: "loop" },
        },
      }),
    ),
  );
  await expect(leadCampaigns("1", token, deadline())).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it("verifies campaign ad-account ownership before discovering ads or Pages", async () => {
  fetcher.mockResolvedValue(
    response({ id: "10", account_id: "999", objective: "OUTCOME_LEADS" }),
  );
  await expect(leadScope("1", "10", token, deadline())).rejects.toMatchObject({
    status: 404,
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("intersects campaign creative Pages with granted Page access and never returns Page tokens to forms", async () => {
  fetcher
    .mockResolvedValueOnce(
      response({
        id: "10",
        name: "A",
        account_id: "1",
        objective: "OUTCOME_LEADS",
      }),
    )
    .mockResolvedValueOnce(
      response({
        data: [
          {
            id: "20",
            name: "Ad",
            creative: { object_story_spec: { page_id: "30" } },
          },
        ],
      }),
    )
    .mockResolvedValueOnce(
      response({
        data: [
          { id: "30", name: "Own Page", access_token: pageToken },
          { id: "31", name: "Other Page", access_token: "OTHER" },
        ],
      }),
    )
    .mockResolvedValueOnce(
      response({ data: [{ id: "40", name: "Form", status: "ACTIVE" }] }),
    );
  const selected = await leadScope("1", "10", token, deadline());
  expect([...selected.pages.keys()]).toEqual(["30"]);
  const forms = await leadForms(selected, deadline());
  expect(forms).toEqual([
    {
      id: "40",
      name: "Form",
      status: "ACTIVE",
      pageId: "30",
      pageName: "Own Page",
    },
  ]);
  expect(JSON.stringify(forms)).not.toContain(pageToken);
});
it("rejects unrelated Pages and forms before retrieving contact details", async () => {
  await expect(
    leadSource(scope, "999", "40", deadline()),
  ).rejects.toMatchObject({ status: 404 });
  expect(fetcher).not.toHaveBeenCalled();
  fetcher.mockResolvedValue(response({ data: [{ id: "41" }] }));
  await expect(leadSource(scope, "30", "40", deadline())).rejects.toMatchObject(
    { status: 404 },
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("locally verifies campaign/ad/form/date attribution and excludes organic or unmatched submissions", async () => {
  fetcher.mockResolvedValue(
    response({
      data: [
        row,
        { ...row, id: "61", ad_id: "99" },
        { ...row, id: "62", campaign_id: "99" },
        { ...row, id: "63", form_id: "99" },
        { ...row, id: "64", is_organic: true },
        { ...row, id: "65", created_time: "2026-11-14T23:59Z" },
        { ...row, id: "66", created_time: "2026-11-16T00:00Z" },
        row,
      ],
    }),
  );
  const result = await leadPage(
    scope,
    "40",
    pageToken,
    { start: "2026-11-15", end: "2026-11-15" },
    deadline(),
  );
  expect(result.leads).toHaveLength(1);
  expect(result.leads[0]).toMatchObject({
    id: "60",
    campaignName: "Campaign A",
    answers: { email: ["example@example.test"] },
  });
  expect(result.filtered).toBe(true);
  expect(String(fetcher.mock.calls[0][0])).not.toContain(pageToken);
  expect(fetcher.mock.calls[0][1].headers.Authorization).toBe(
    `Bearer ${pageToken}`,
  );
});
it("does not leak provider messages or credential-bearing network errors", async () => {
  for (const value of [
    response(
      { error: { code: 200, message: "SECRET_CONTACT email@example.test" } },
      403,
    ),
  ]) {
    fetcher.mockResolvedValue(value);
    await expect(
      leadPage(
        scope,
        "40",
        pageToken,
        { start: "2026-11-15", end: "2026-11-15" },
        deadline(),
      ),
    ).rejects.toThrow("Meta denied lead access");
  }
  fetcher.mockRejectedValue(
    new Error("https://graph.facebook.com?access_token=SECRET"),
  );
  await expect(leadCampaigns("1", token, deadline())).rejects.not.toThrow(
    "SECRET",
  );
});
it("bounds response bytes before parsing contacts", async () => {
  fetcher.mockResolvedValue(new Response("x".repeat(4 * 1024 * 1024 + 1)));
  await expect(leadCampaigns("1", token, deadline())).rejects.toThrow(
    "Meta could not return lead data",
  );
});
it("exports from the first page, deduplicates IDs and refuses incomplete pagination", async () => {
  fetcher
    .mockResolvedValueOnce(
      response({
        data: [row],
        paging: { next: "ignored", cursors: { after: "next" } },
      }),
    )
    .mockResolvedValueOnce(response({ data: [row, { ...row, id: "61" }] }));
  expect(
    await exportLeads(
      scope,
      "40",
      pageToken,
      { start: "2026-11-15", end: "2026-11-15" },
      deadline(),
    ),
  ).toHaveLength(2);
  fetcher.mockImplementation(() =>
    Promise.resolve(
      response({
        data: [row],
        paging: { next: "ignored", cursors: { after: "loop" } },
      }),
    ),
  );
  await expect(
    exportLeads(
      scope,
      "40",
      pageToken,
      { start: "2026-11-15", end: "2026-11-15" },
      deadline(),
    ),
  ).rejects.toMatchObject({ status: 422 });
});
it("fails closed on malformed contacts instead of partially normalizing them", async () => {
  fetcher.mockResolvedValue(
    response({
      data: [
        { ...row, field_data: [{ name: "email", values: [{ raw: "bad" }] }] },
      ],
    }),
  );
  await expect(
    leadPage(
      scope,
      "40",
      pageToken,
      { start: "2026-11-15", end: "2026-11-15" },
      deadline(),
    ),
  ).rejects.toThrow();
});

it("refuses an export that would need more than 50 provider pages without returning partial contacts", async () => {
  let call = 0;
  fetcher.mockImplementation(() => {
    const offset = call++;
    return Promise.resolve(
      response({
        data: Array.from({ length: 100 }, (_, i) => ({
          ...row,
          id: String(1000 + offset * 100 + i),
        })),
        paging: { next: "ignored", cursors: { after: `page${offset + 1}` } },
      }),
    );
  });
  await expect(
    exportLeads(
      scope,
      "40",
      pageToken,
      { start: "2026-11-15", end: "2026-11-15" },
      deadline(),
    ),
  ).rejects.toMatchObject({ status: 422 });
  expect(fetcher).toHaveBeenCalledTimes(50);
});
it("keeps custom field names such as __proto__ as plain answers without changing object prototypes", async () => {
  fetcher.mockResolvedValue(
    response({
      data: [
        {
          ...row,
          field_data: [{ name: "__proto__", values: ["Example answer"] }],
        },
      ],
    }),
  );
  const result = await leadPage(
    scope,
    "40",
    pageToken,
    { start: "2026-11-15", end: "2026-11-15" },
    deadline(),
  );
  expect(Object.getPrototypeOf(result.leads[0].answers)).toBeNull();
  expect(result.leads[0].answers.__proto__).toEqual(["Example answer"]);
});

it("identifies missing, declined and expired scopes without blaming Page access", async () => {
  fetcher.mockResolvedValue(
    response({
      data: [
        { permission: "ads_read", status: "granted" },
        { permission: "ads_management", status: "granted" },
        { permission: "business_management", status: "granted" },
        { permission: "pages_manage_ads", status: "granted" },
        { permission: "pages_show_list", status: "granted" },
        { permission: "pages_read_engagement", status: "granted" },
        { permission: "leads_retrieval", status: "declined" },
      ],
    }),
  );
  await expect(requireLeadPermissions(token, deadline())).rejects.toMatchObject(
    {
      status: 403,
      code: "META_LEAD_PERMISSIONS_MISSING",
      missingPermissions: ["leads_retrieval"],
    },
  );
  fetcher.mockResolvedValue(
    response({
      data: [
        { permission: "ads_read", status: "granted" },
        { permission: "ads_management", status: "granted" },
        { permission: "business_management", status: "granted" },
        { permission: "pages_manage_ads", status: "granted" },
        { permission: "pages_show_list", status: "expired" },
        { permission: "pages_read_engagement", status: "granted" },
        { permission: "leads_retrieval", status: "granted" },
      ],
    }),
  );
  await expect(requireLeadPermissions(token, deadline())).rejects.toMatchObject(
    { missingPermissions: ["pages_show_list"] },
  );
});
it("allows all granted lead permissions to proceed", async () => {
  fetcher.mockResolvedValue(
    response({
      data: [
        "ads_read",
        "ads_management",
        "business_management",
        "pages_manage_ads",
        "pages_show_list",
        "pages_read_engagement",
        "leads_retrieval",
      ].map((permission) => ({ permission, status: "granted" })),
    }),
  );
  await expect(
    requireLeadPermissions(token, deadline()),
  ).resolves.toBeUndefined();
});

it("rejects a reporting/lead token missing the documented management scopes", async () => {
  fetcher.mockResolvedValue(
    response({
      data: [
        "ads_read",
        "pages_show_list",
        "pages_read_engagement",
        "leads_retrieval",
      ].map((permission) => ({ permission, status: "granted" })),
    }),
  );
  await expect(requireLeadPermissions(token, deadline())).rejects.toMatchObject(
    {
      status: 403,
      missingPermissions: [
        "ads_management",
        "business_management",
        "pages_manage_ads",
      ],
    },
  );
});

it("names the business_management dependency when it alone is missing", async () => {
  fetcher.mockResolvedValue(
    response({
      data: [
        "ads_read",
        "ads_management",
        "pages_manage_ads",
        "pages_show_list",
        "pages_read_engagement",
        "leads_retrieval",
      ].map((permission) => ({ permission, status: "granted" })),
    }),
  );
  await expect(requireLeadPermissions(token, deadline())).rejects.toMatchObject(
    { status: 403, missingPermissions: ["business_management"] },
  );
});
