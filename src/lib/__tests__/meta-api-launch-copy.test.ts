import { describe, expect, it } from "vitest";
import { homeCopy } from "../home-i18n";
import { marketingCopy } from "../marketing-i18n";
import { SITE_LOCALES } from "../site-theme";
import { PRICING_FAQS } from "../pricing-faq";
import { META_V1_PROMISE_BULLETS } from "../product-positioning";
import { LAUNCHING_SOON_PLATFORMS_LABEL } from "../meta-launch-scope";
import { META_ADS_SCOPES } from "../meta-api";
describe("Meta API public launch claims", () => {
  it.each(SITE_LOCALES)("keeps live API and deferred platforms accurate for $id", ({id}) => {
    const home = homeCopy(id);
    expect(marketingCopy(id).heroSubtext).toMatch(/Meta Ads/);
    expect(JSON.stringify(marketingCopy(id))).not.toMatch(/Google Ads|TikTok/);
    expect(home.howItWorksSteps[0].description).toMatch(/sync/);
    expect(home.features[0].description).toMatch(/API sync/);
    expect(home.pricing.plans.starter.features.join(" ")).toMatch(/API sync.*live/);
    expect(home.pricingComparison.metaReporting).toContain("API sync");
    expect(JSON.stringify(home)).not.toMatch(/Google Ads|TikTok/);
  });
  it("distinguishes scheduled drafts from client delivery on Pricing", () => {
    const schedule = PRICING_FAQS.find(({ q }) => q === "Which reports can I schedule?")?.a;
    expect(schedule).toMatch(/Meta Ads.*daily, weekly, fortnightly or monthly/);
    expect(schedule).toMatch(/monthly.*Google Analytics 4 \(GA4\).*Search Console/i);
    expect(schedule).toMatch(/two or three.*unified monthly/i);

    const delivery = PRICING_FAQS.find(({ q }) => q.includes("without my review"))?.a;
    expect(delivery).toMatch(/^No\..*review.*recipients/i);
    expect(delivery).toMatch(/approve.*send/i);
  });
  it("keeps ad reporting scoped to Meta and retains read-only permission scope", () => {
    expect(PRICING_FAQS[0].a).toContain("included in every plan");
    expect(PRICING_FAQS.find(item => item.q.includes("Google Ads and TikTok Ads"))?.a).toContain("Google Ads and TikTok Ads reporting are coming soon.");
    expect(PRICING_FAQS.map(item=>item.a).join(" ")).not.toMatch(/Meta.*launching soon/);
    expect(META_V1_PROMISE_BULLETS.join(" ")).not.toMatch(/Google Ads|TikTok/);
    expect(LAUNCHING_SOON_PLATFORMS_LABEL).not.toContain("Meta");
    expect(META_ADS_SCOPES).toEqual(["ads_read"]);
  });
});
