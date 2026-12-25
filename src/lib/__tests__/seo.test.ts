import { describe, expect, it } from "vitest";
import {
  ROOT_METADATA,
  organizationPageJsonLd,
  faqPageJsonLd,
  HOME_JSON_LD,
  howToJsonLd,
  pageMetadata,
  PRODUCT_FAQ_SCHEMA,
} from "@/lib/seo";

describe("seo", () => {
  it("keeps error and private pages free of inherited public index directives", () => {
    expect(ROOT_METADATA.alternates?.canonical).toBeUndefined();
    expect(ROOT_METADATA.robots).toBeUndefined();
    expect(ROOT_METADATA.keywords).toBeUndefined();
  });

  it("connects company pages to the homepage organization and site", () => {
    const ids = HOME_JSON_LD["@graph"].map((node) => node["@id"]);
    for (const path of ["/about", "/contact"] as const) {
      const page = organizationPageJsonLd(path);
      expect(page.url).toBe("https://nextreport.net" + path);
      expect(ids).toContain(page.isPartOf["@id"]);
      expect(ids).toContain(page.about["@id"]);
    }
  });

  it("builds page metadata with canonical and large twitter card", () => {
    const meta = pageMetadata({
      title: "Pricing",
      description: "Test description for pricing page metadata.",
      path: "/pricing",
    });
    expect(meta.alternates?.canonical).toBe("https://nextreport.net/pricing");
    expect((meta.twitter && "card" in meta.twitter ? meta.twitter.card : undefined)).toBe("summary_large_image");
    expect(meta.keywords).toBeUndefined();
    expect(meta.openGraph?.locale).toBe("en_IN");
  });

  it("does not include fake aggregate ratings in software schema", () => {
    const graph = HOME_JSON_LD["@graph"] as readonly Record<string, unknown>[];
    const software = graph.find((node) => node["@type"] === "SoftwareApplication");
    expect(software).toBeDefined();
    expect(software).not.toHaveProperty("aggregateRating");
  });

  it("builds FAQ and HowTo schema helpers", () => {
    const faq = faqPageJsonLd(PRODUCT_FAQ_SCHEMA.slice(0, 1));
    expect(faq.mainEntity).toHaveLength(1);
    const howTo = howToJsonLd("Test", "Desc", [{ name: "Step 1", text: "Do thing" }]);
    expect(howTo.step).toHaveLength(1);
    expect(howTo).not.toHaveProperty("totalTime");
  });
});
