import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MetaHierarchySelection } from "../meta-hierarchy-selection";
import { defaultCustomization } from "@/lib/performance-monitor/customization";
import type { CampaignPerformance } from "@/lib/performance-monitor/facts";
const campaigns = [
  { id: "1", name: "Campaign Alpha" },
  { id: "2", name: "Campaign Beta" },
] as CampaignPerformance[];
const render = (value = defaultCustomization()) =>
  renderToStaticMarkup(
    <MetaHierarchySelection
      clientId="client"
      checkedAt="2026-12-02T00:00:00.000Z"
      campaigns={campaigns}
      value={value}
      onChange={() => {}}
      disabled={false}
    />,
  );
it("shows every campaign with its own collapsed ad-set dropdown, selected by default", () => {
  const html = render();
  expect(html.match(/type="checkbox"[^>]*checked=""/g)).toHaveLength(3);
  expect(html).toContain("Ad sets for Campaign Alpha");
  expect(html).toContain("Ad sets for Campaign Beta");
  expect(html.match(/aria-expanded="false"/g)).toHaveLength(2);
  expect(html).not.toContain("Campaign for ad sets");
  expect(html).not.toContain("Ad set for ads");
  expect(html).not.toContain("<select");
  expect(html).toContain("Ad sets and ads are optional and start unchecked");
});
it("restores campaign selections and keeps their selected descendant counts with their parent", () => {
  const html = render({
    filters: { campaignIds: ["1"], metricKeys: null },
    adsets: [{ id: "10", campaignId: "1", name: "Set Alpha" }],
    ads: [
      {
        id: "100",
        campaignId: "1",
        adsetId: "10",
        adsetName: "Set Alpha",
        name: "Ad Alpha",
      },
    ],
  });
  expect(html).toContain("1 of 2 campaigns selected");
  expect(html).toContain("1 ad set · 1 ad selected");
  expect(html).toMatch(
    /aria-label="Ad sets for Campaign Beta"[^>]*disabled=""/,
  );
});
