import { afterEach, describe, expect, it, vi } from "vitest";
import {
  META_ADS_SCOPES,
  buildMetaConnectUrl,
  createMetaDeletionConfirmationCode,
  exchangeForLongLivedToken,
  exchangeMetaAuthCode,
  fetchMetaAdAccountInsights,
  fetchMetaPerformancePeriodInsights,
  fetchMetaAdAccounts,
  fetchMetaUserProfile,
  formatMetaInsightsErrorMessage,
  metaApiVersion,
  metaGraphBase,
  parseMetaSignedRequest,
  splitIsoDateRangeIntoChunks,
} from "../meta-api";
import { createHmac } from "node:crypto";

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.META_APP_ID;
  delete process.env.META_APP_SECRET;
  delete process.env.META_API_VERSION;
});

describe("META_ADS_SCOPES", () => {
  it("requests read-only ads scopes, not ads_management", () => {
    expect(META_ADS_SCOPES).toEqual(["ads_read", "email"]);
    expect(META_ADS_SCOPES).not.toContain("ads_management");
  });
});

describe("metaApiVersion", () => {
  it("defaults to v26.0", () => {
    expect(metaApiVersion()).toBe("v26.0");
    expect(metaGraphBase()).toBe("https://graph.facebook.com/v26.0");
  });

  it("respects META_API_VERSION override", () => {
    process.env.META_API_VERSION = "v25.0";
    expect(metaApiVersion()).toBe("v25.0");
  });
});

describe("buildMetaConnectUrl", () => {
  it("builds a Facebook OAuth URL with ads_read scopes", () => {
    process.env.META_APP_ID = "app-123";
    const url = new URL(buildMetaConnectUrl("https://nextreport.net/api/meta/callback", "state-abc"));
    expect(url.hostname).toBe("www.facebook.com");
    expect(url.searchParams.get("client_id")).toBe("app-123");
    expect(url.searchParams.get("redirect_uri")).toBe("https://nextreport.net/api/meta/callback");
    expect(url.searchParams.get("scope")).toBe("ads_read,email");
    expect(url.searchParams.get("state")).toBe("state-abc");
  });
});

describe("exchangeMetaAuthCode", () => {
  it("exchanges an authorization code for tokens", async () => {
    process.env.META_APP_ID = "app-123";
    process.env.META_APP_SECRET = "secret-456";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ access_token: "short-token", expires_in: 3600 }),
      }),
    );

    const tokens = await exchangeMetaAuthCode("code-xyz", "https://nextreport.net/api/meta/callback");
    expect(tokens.access_token).toBe("short-token");
  });
});

describe("exchangeForLongLivedToken", () => {
  it("requests fb_exchange_token grant", async () => {
    process.env.META_APP_ID = "app-123";
    process.env.META_APP_SECRET = "secret-456";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: "long-token", expires_in: 5184000 }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const tokens = await exchangeForLongLivedToken("short-token");
    expect(tokens.access_token).toBe("long-token");

    const calledUrl = fetchMock.mock.calls[0][0] as string;
    expect(calledUrl).toContain("grant_type=fb_exchange_token");
    expect(calledUrl).toContain("fb_exchange_token=short-token");
  });
});

describe("fetchMetaUserProfile", () => {
  it("returns id and name from /me", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ id: "meta-user-1", name: "Reviewer" }),
      }),
    );

    const profile = await fetchMetaUserProfile("token");
    expect(profile).toEqual({ id: "meta-user-1", name: "Reviewer" });
  });
});

describe("fetchMetaAdAccounts", () => {
  it("returns ad account rows from /me/adaccounts", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: [{ id: "act_123", name: "Test Account", account_id: "123", account_status: 1 }],
        }),
      }),
    );

    const accounts = await fetchMetaAdAccounts("token");
    expect(accounts).toHaveLength(1);
    expect(accounts[0].name).toBe("Test Account");
  });
});

describe("Meta read credential boundaries", () => {
  it("paginates accounts, strips URL tokens and adds app-secret proof", async () => {
    process.env.META_APP_SECRET = "test-app-secret";
    const fetchMock = vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({data:[{id:"act_1",name:"First"}],paging:{next:"https://graph.facebook.com/v26.0/me/adaccounts?after=next&access_token=leaked-url-token"}})}).mockResolvedValueOnce({ok:true,json:async()=>({data:[{id:"act_2",name:"Second"}]})});
    vi.stubGlobal("fetch",fetchMock);
    expect(await fetchMetaAdAccounts("private-token")).toHaveLength(2);
    for(const [url,init] of fetchMock.mock.calls){expect(url).not.toContain("access_token=");expect(url).not.toContain("private-token");expect(url).toContain("appsecret_proof=");expect(init.headers.Authorization).toBe("Bearer private-token");expect(init.method).toBe("GET");expect(init.cache).toBe("no-store");}
  });
  it("rejects cross-origin pagination before forwarding credentials", async () => {
    const fetchMock=vi.fn().mockResolvedValue({ok:true,json:async()=>({data:[],paging:{next:"https://untrusted.example/collect?access_token=token"}})});
    vi.stubGlobal("fetch",fetchMock);await expect(fetchMetaAdAccounts("private-token")).rejects.toThrow(/Invalid Meta/);expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("does not expose raw OAuth errors or provider tokens in exceptions", async () => {
    process.env.META_APP_ID="app";process.env.META_APP_SECRET="secret";
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:false,status:400,text:async()=>"access_token=private-token"}));
    await expect(exchangeMetaAuthCode("code","https://nextreport.net/api/meta/callback")).rejects.toThrow("Could not connect to Meta");
  });
});

describe("parseMetaSignedRequest", () => {
  function signPayload(payload: object, secret: string): string {
    const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const encodedSig = createHmac("sha256", secret).update(encodedPayload).digest("base64url");
    return `${encodedSig}.${encodedPayload}`;
  }

  it("parses a valid signed_request", () => {
    const secret = "test-secret";
    const signed = signPayload({ user_id: "999", algorithm: "HMAC-SHA256" }, secret);
    const parsed = parseMetaSignedRequest(signed, secret);
    expect(parsed?.user_id).toBe("999");
  });

  it("returns null for invalid signatures", () => {
    const signed = signPayload({ user_id: "999" }, "secret-a");
    expect(parseMetaSignedRequest(signed, "secret-b")).toBeNull();
  });
});

describe("createMetaDeletionConfirmationCode", () => {
  it("includes the Meta user id", () => {
    const code = createMetaDeletionConfirmationCode("meta-42");
    expect(code).toMatch(/^nre-del-meta-42-/);
  });
});

describe("formatMetaInsightsErrorMessage", () => {
  it("replaces Meta's generic unknown error with actionable guidance", () => {
    const message = formatMetaInsightsErrorMessage({ message: "An unknown error occurred", code: 1 });
    expect(message).toContain("Wait a few seconds");
    expect(message).not.toBe("An unknown error occurred");
  });
});

describe("splitIsoDateRangeIntoChunks", () => {
  it("splits a 30-day range into weekly chunks", () => {
    const chunks = splitIsoDateRangeIntoChunks("2026-08-15", "2026-09-13", 7);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0]).toEqual({ sinceIso: "2026-08-15", untilIso: "2026-08-21" });
    expect(chunks.at(-1)?.untilIso).toBe("2026-09-13");
  });
});

describe("fetchMetaAdAccountInsights", () => {
  it("retries transient Meta code 1 errors before succeeding", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({ error: { message: "An unknown error occurred", code: 1 } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          data: [{ campaign_name: "Test", adset_name: "Broad", date_start: "2026-09-01", spend: "10" }],
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const promise = fetchMetaAdAccountInsights({
      accessToken: "token",
      adAccountId: "act_123",
      sinceIso: "2026-09-01",
      untilIso: "2026-09-01",
    });
    await vi.runAllTimersAsync();
    const rows = await promise;

    expect(rows).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("fetches multi-week ranges in weekly chunks (avoids one slow 30-day insights call)", async () => {
    vi.useFakeTimers();
    const ranges: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      const parsed = new URL(url);
      const range = JSON.parse(parsed.searchParams.get("time_range") ?? "{}") as {
        since?: string;
        until?: string;
      };
      ranges.push(`${range.since}:${range.until}`);

      return {
        ok: true,
        json: async () => ({
          data: [
            {
              campaign_name: "Chunked",
              adset_name: "Broad",
              date_start: range.since,
              spend: "5",
            },
          ],
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const promise = fetchMetaAdAccountInsights({
      accessToken: "token",
      adAccountId: "act_123",
      sinceIso: "2026-09-01",
      untilIso: "2026-09-14",
    });
    await vi.runAllTimersAsync();
    const rows = await promise;

    expect(ranges.some((r) => r.startsWith("2026-09-01:2026-09-07"))).toBe(true);
    expect(ranges.some((r) => r.startsWith("2026-09-08:2026-09-14"))).toBe(true);
    expect(rows.length).toBeGreaterThan(1);
    vi.useRealTimers();
  });

  it("uses smaller windows for ad-set level sync", async () => {
    const ranges: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      const parsed = new URL(url);
      const range = JSON.parse(parsed.searchParams.get("time_range") ?? "{}") as {
        since?: string;
        until?: string;
      };
      ranges.push(`${range.since}:${range.until}`);
      return {
        ok: true,
        json: async () => ({
          data: [{ campaign_name: "A", adset_name: "B", date_start: range.since, spend: "1" }],
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    await fetchMetaAdAccountInsights({
      accessToken: "token",
      adAccountId: "act_123",
      sinceIso: "2026-09-01",
      untilIso: "2026-09-12",
      level: "adset",
    });

    expect(ranges).toContain("2026-09-01:2026-09-05");
    expect(ranges).toContain("2026-09-06:2026-09-10");
    expect(ranges).toContain("2026-09-11:2026-09-12");
  });
});

describe("strict wizard insight source contract", () => {
  it("keeps action-only fields and attribution settings across chunks and pagination", async () => {
    const urls: URL[] = [];
    vi.stubGlobal("fetch", vi.fn(async (rawUrl: string) => {
      const url = new URL(rawUrl); urls.push(url);
      const range = JSON.parse(url.searchParams.get("time_range")!);
      if (range.since === "2026-10-01" && !url.searchParams.has("after")) {
        const next = new URL(url); next.searchParams.set("after", "next-page");
        return new Response(JSON.stringify({ data: [], paging: { next: next.toString() } }));
      }
      return new Response(JSON.stringify({ data: [] }));
    }));
    await fetchMetaAdAccountInsights({ accessToken: "fixture-token", adAccountId: "123", sinceIso: "2026-10-01", untilIso: "2026-10-12", level: "adset", includeResultChannels: false });
    expect(urls).toHaveLength(4);
    for (const url of urls) {
      const fields = url.searchParams.get("fields")!.split(",");
      expect(fields).toContain("actions"); expect(fields).toContain("spend"); expect(fields).toContain("clicks");
      for (const field of ["results", "objective_results", "cost_per_result", "cost_per_objective_result"]) expect(fields).not.toContain(field);
      expect(url.searchParams.get("use_unified_attribution_setting")).toBe("true");
      expect(url.searchParams.get("fields")?.split(",")).toContain("conversions");
      expect(url.searchParams.get("action_report_time")).toBe("impression");
      expect(url.searchParams.get("time_increment")).toBe("1");
      expect(url.searchParams.has("access_token")).toBe(false);
    }
  });
  it("retains the legacy result fields for existing non-wizard callers", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [] }))); vi.stubGlobal("fetch", fetch);
    await fetchMetaAdAccountInsights({ accessToken: "fixture-token", adAccountId: "123", sinceIso: "2026-10-01", untilIso: "2026-10-01" });
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get("fields")!.split(",")).toContain("results");
  });
});

it("fetches independent windows in two bounded waves and keeps chronological output", async () => {
  vi.useFakeTimers();
  let active=0, peak=0;
  const fetchMock=vi.fn(async(raw:string)=>{
    const range=JSON.parse(new URL(raw).searchParams.get("time_range")!);
    active++;peak=Math.max(peak,active);
    await new Promise(resolve=>setTimeout(resolve,200));active--;
    return new Response(JSON.stringify({data:[{campaign_name:"Example",date_start:range.since,spend:"1"}]}));
  });
  vi.stubGlobal("fetch",fetchMock);
  const pending=fetchMetaAdAccountInsights({accessToken:"test",adAccountId:"123",sinceIso:"2026-09-01",untilIso:"2026-09-21"});
  expect(fetchMock).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(200);expect(fetchMock).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(200);
  expect((await pending).map(row=>row.date_start)).toEqual(["2026-09-01","2026-09-08","2026-09-15"]);
  expect(peak).toBe(2);vi.useRealTimers();
});

it("scopes full-period account insights by campaign IDs for unique reach",async()=>{
 const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{date_start:"2026-11-02",date_stop:"2026-12-01",spend:"100",reach:"70",impressions:"1000"}]}),{status:200}));vi.stubGlobal("fetch",fetch);
 await fetchMetaPerformancePeriodInsights({accessToken:"test-token",adAccountId:"123",sinceIso:"2026-11-02",untilIso:"2026-12-01",level:"account",campaignIds:["1","2"]});
 const url=new URL(String(fetch.mock.calls[0][0]));expect(url.searchParams.get("level")).toBe("account");expect(JSON.parse(url.searchParams.get("filtering")!)).toEqual([{field:"campaign.id",operator:"IN",value:["1","2"]}]);expect(url.searchParams.get("time_increment")).toBe("all_days");
 await expect(fetchMetaPerformancePeriodInsights({accessToken:"test-token",adAccountId:"123",sinceIso:"2026-11-02",untilIso:"2026-12-01",level:"account",campaignIds:[]})).rejects.toThrow();
});
it('requests ad insights with verified campaign/ad-set filters and full-period fields',async()=>{
 const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[]}),{status:200}));vi.stubGlobal('fetch',fetch);
 await fetchMetaPerformancePeriodInsights({accessToken:'test',adAccountId:'123',sinceIso:'2026-11-02',untilIso:'2026-12-01',level:'ad',campaignIds:['1'],adsetId:'10'});
 const url=new URL(String(fetch.mock.calls[0][0]));expect(url.searchParams.get('level')).toBe('ad');expect(JSON.parse(url.searchParams.get('filtering')!)).toEqual([{field:'campaign.id',operator:'IN',value:['1']},{field:'adset.id',operator:'IN',value:['10']}]);expect(url.searchParams.get('fields')).toContain('ad_id,ad_name');expect(url.searchParams.get('fields')).toContain('video_thruplay_watched_actions');expect(url.searchParams.get('fields')?.split(',')).not.toContain('results');expect(url.searchParams.get('time_increment')).toBe('all_days');
 await expect(fetchMetaPerformancePeriodInsights({accessToken:'test',adAccountId:'123',sinceIso:'2026-11-02',untilIso:'2026-12-01',level:'ad',campaignIds:['1']})).rejects.toThrow();
});
