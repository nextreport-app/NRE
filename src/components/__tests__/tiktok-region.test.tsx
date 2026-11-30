import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TikTokAdsSettings } from "../tiktok-ads-settings";
import { isIndiaCountryCode } from "@/lib/visitor-geo";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace() {}, refresh() {} }),
}));
it.each(["US", "GB", "AU", null])(
  "does not show India unavailable message to a %s visitor",
  (country) => {
    const html = renderToStaticMarkup(
      <TikTokAdsSettings
        initialConnectedName={null}
        initialConnected={false}
        justConnected={false}
        connectError={null}
        tiktokConfigured
        regionRestricted={isIndiaCountryCode(country)}
      />,
    );
    expect(html).not.toContain("unavailable in India");
    expect(html).toContain("/api/tiktok/connect");
  },
);
it("shows the India restriction only for detected India", () => {
  const html = renderToStaticMarkup(
    <TikTokAdsSettings
      initialConnectedName={null}
      initialConnected={false}
      justConnected={false}
      connectError={null}
      tiktokConfigured
      regionRestricted={isIndiaCountryCode("IN")}
    />,
  );
  expect(html).toContain("unavailable in India");
  expect(html).not.toContain("/api/tiktok/connect");
});
