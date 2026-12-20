import { describe, expect, it } from "vitest";
import { isIndiaCountryCode, shouldShowTikTokToVisitor, visitorCountryCodeFromHeaders } from "../visitor-geo";

describe("visitor geo", () => {
  it("detects India country code", () => {
    expect(isIndiaCountryCode("IN")).toBe(true);
    expect(isIndiaCountryCode(" in ")).toBe(true);
    expect(isIndiaCountryCode("US")).toBe(false);
  });

  it("limits TikTok outside India without treating unknown location as India", () => {
    expect(shouldShowTikTokToVisitor("IN")).toBe(false);
    expect(shouldShowTikTokToVisitor("US")).toBe(true);
    expect(shouldShowTikTokToVisitor("GB")).toBe(true);
    expect(shouldShowTikTokToVisitor(null)).toBe(true);
    expect(shouldShowTikTokToVisitor(undefined)).toBe(true);
  });
});

it('uses Cloudflare country before legacy hosting headers', () => {
 expect(visitorCountryCodeFromHeaders(new Headers({'cf-ipcountry':'IN','x-vercel-ip-country':'US'}))).toBe('IN');
 expect(visitorCountryCodeFromHeaders(new Headers({'x-vercel-ip-country':'GB'}))).toBe('GB');
 expect(visitorCountryCodeFromHeaders(new Headers({'cf-ipcountry':'XX','x-vercel-ip-country':'IN'}))).toBeNull();
 expect(visitorCountryCodeFromHeaders(new Headers({'cf-ipcountry':'invalid'}))).toBeNull();
});
