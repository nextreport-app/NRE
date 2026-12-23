import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { createHmac } from "node:crypto";
import { socialGraph, safeSocialUrl } from "../graph";
import {
  socialOAuthStart,
  verifySocialState,
  socialSignedUser,
} from "../oauth";
beforeEach(() => {
  vi.stubEnv("SOCIAL_META_APP_ID", "social-app");
  vi.stubEnv("SOCIAL_META_APP_SECRET", "social-secret");
  vi.stubEnv("AUTH_SECRET", "a".repeat(40));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
describe("social grant boundaries", () => {
  it("binds encrypted OAuth state to user, nonce and time", () => {
    vi.useFakeTimers();
    const start = socialOAuthStart(
        "owner",
        "https://example.com/api/social/meta/callback",
      ),
      state = new URL(start.url).searchParams.get("state");
    expect(() => verifySocialState(start.cookie, state, "owner")).not.toThrow();
    expect(() => verifySocialState(start.cookie, state, "other")).toThrow();
    expect(() =>
      verifySocialState(start.cookie, "f".repeat(48), "owner"),
    ).toThrow();
    expect(() =>
      verifySocialState(
        JSON.stringify({ userId: "owner", state, issuedAt: Date.now() }),
        state,
        "owner",
      ),
    ).toThrow();
    vi.advanceTimersByTime(600001);
    expect(() => verifySocialState(start.cookie, state, "owner")).toThrow();
  });
  it("keeps Ads scopes and configuration separate", () => {
    const url = new URL(
      socialOAuthStart("owner", "https://example.com/callback").url,
    );
    expect(url.searchParams.get("client_id")).toBe("social-app");
    expect(url.searchParams.get("scope")).not.toContain("ads_read");
    expect(url.searchParams.get("scope")).toContain("read_insights");
  });
  it("validates signed deletion only against this social app", () => {
    const payload = Buffer.from(
        JSON.stringify({ algorithm: "HMAC-SHA256", user_id: "123" }),
      ).toString("base64url"),
      signed =
        createHmac("sha256", "social-secret")
          .update(payload)
          .digest("base64url") +
        "." +
        payload;
    expect(socialSignedUser(signed)).toBe("123");
    expect(socialSignedUser("a" + signed)).toBeNull();
    expect(socialSignedUser(signed + ".extra")).toBeNull();
  });
});
describe("safe read-only Graph requests", () => {
  it("uses a fixed provider host, bearer header and proof, never a token URL", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ data: [] }));
    vi.stubGlobal("fetch", fetch);
    await socialGraph("123/insights", { metric: "views" }, "private-token");
    const [url, options] = fetch.mock.calls[0];
    expect(url.origin).toBe("https://graph.facebook.com");
    expect(url.searchParams.has("access_token")).toBe(false);
    expect(url.searchParams.get("appsecret_proof")).toHaveLength(64);
    expect(options.headers.Authorization).toBe("Bearer private-token");
    expect(options.redirect).toBe("error");
    expect(options.cache).toBe("no-store");
  });
  it("rejects arbitrary hosts and graph mutations before fetching", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const path of [
      "https://evil.test",
      "123/feed",
      "123/../me",
      "123/messages",
    ])
      await expect(socialGraph(path, {}, "token")).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("redacts raw provider errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json(
            { error: { code: 190, message: "private-token" } },
            { status: 400 },
          ),
        ),
    );
    await expect(socialGraph("123", {}, "private-token")).rejects.toThrow(
      "Reconnect",
    );
    await expect(socialGraph("123", {}, "private-token")).rejects.not.toThrow(
      "private-token",
    );
  });
  it("allowlists public links and image hosts without exposing credentials", () => {
    expect(
      safeSocialUrl("https://scontent.foo.fbcdn.net/photo.jpg", "image"),
    ).toBeTruthy();
    for (const url of [
      "http://facebook.com/x",
      "https://facebook.com.evil.test/x",
      "https://user:pw@facebook.com/x",
      "https://facebook.com/x?access_token=secret",
      "https://facebook.com/x#appsecret_proof=secret",
      "javascript:alert(1)",
    ])
      expect(safeSocialUrl(url, "permalink")).toBeNull();
    expect(safeSocialUrl("https://facebook.com/post", "image")).toBeNull();
  });
});

it("requests business access only through the explicit business flow and binds that purpose to OAuth state",()=>{
 vi.stubEnv("SOCIAL_META_LOGIN_CONFIG_ID","normal-config");
 vi.stubEnv("SOCIAL_META_BUSINESS_LOGIN_CONFIG_ID","business-config");
 const normal=socialOAuthStart("owner","https://app.test/callback");
 expect(new URL(normal.url).searchParams.get("scope")).not.toContain("business_management");
 expect(new URL(normal.url).searchParams.get("config_id")).toBe("normal-config");
 const business=socialOAuthStart("owner","https://app.test/callback",true),url=new URL(business.url);
 expect(url.searchParams.get("scope")).toContain("business_management");
 expect(url.searchParams.get("scope")).not.toContain("ads_management");
 expect(url.searchParams.get("config_id")).toBe("business-config");
 expect(verifySocialState(business.cookie,url.searchParams.get("state"),"owner")).toEqual({businessAccess:true});
});

it("uses the saved NextReport business configuration without changing ordinary Page login",()=>{
 vi.stubEnv("SOCIAL_META_BUSINESS_LOGIN_CONFIG_ID","");
 vi.stubEnv("SOCIAL_META_LOGIN_CONFIG_ID","ordinary-page-config");
 const business=new URL(socialOAuthStart("owner","https://app.test/callback",true).url);
 expect(business.searchParams.get("config_id")).toBe("1892970495387708");
 expect(business.searchParams.get("scope")).toContain("business_management");
 expect(new URL(socialOAuthStart("owner","https://app.test/callback").url).searchParams.get("config_id")).toBe("ordinary-page-config");
});
