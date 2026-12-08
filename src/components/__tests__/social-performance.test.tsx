import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SocialOverviewPanel, SocialAudiencePanel } from "../social/overview";
import { OverviewNavigation } from "../overview-navigation";
import type { SocialOverview } from "@/lib/social/model";
const data: SocialOverview = {
  version: 1,
  propertyId: "owned",
  sourceVersion: "version",
  platform: "facebook",
  range: {
    current: { start: "2026-11-03", end: "2026-12-02" },
    previous: { start: "2026-10-04", end: "2026-11-02" },
    days: 30,
    key: "range",
  },
  fetchedAt: "2026-12-03T12:00Z",
  metrics: [
    {
      key: "views",
      label: "Views",
      definition: "Native views",
      current: { all: { value: 0, series: [] } },
      previous: { all: { value: 100, series: [] } },
    },
    {
      key: "viewers",
      label: "Viewers",
      definition: "Unique total",
      current: { all: { value: null, series: [] } },
      previous: { all: { value: null, series: [] } },
    },
  ],
  followers: 100,
  pageLikes: 80,
  availableModes: ["all"],
  audienceHistory: [],
  warnings: [],
};
describe("social dashboard presentation", () => {
  it("labels exact dates, preserves zero and distinguishes unavailable metrics", () => {
    const html = renderToStaticMarkup(
      <SocialOverviewPanel data={data} mode="all" goal="discovery" />,
    );
    expect(html).toContain("Performance overview");
    expect(html).toContain("3 Nov 2026");
    expect(html).toContain("4 Oct 2026");
    expect(html).toContain("−100%");
    expect(html).not.toContain("Not available");
    expect(html).not.toContain(">Viewers<");
    expect(html).not.toContain("Download");
  });
  it("never labels interest metrics as verified enquiries", () => {
    expect(
      renderToStaticMarkup(
        <SocialOverviewPanel data={data} mode="all" goal="enquiries" />,
      ),
    ).toContain("not verified enquiries or sales");
  });
  it("does not invent historical follower growth from current totals", () => {
    const html = renderToStaticMarkup(<SocialAudiencePanel data={data} />);
    expect(html).toContain("Followers now");
    expect(html).toContain("Page likes now");
    expect(html).not.toContain("Observed follower growth");
    expect(html).not.toContain("+100%");
  });
  it("keeps social navigation outside client-specific reporting scope", () => {
    const html = renderToStaticMarkup(
      <OverviewNavigation current="social" clientId="other" />,
    );
    expect(html).toContain('href="/performance/social?contextClient=other"');
    expect(html).not.toContain("/performance/social?client=");
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  });
});

it("does not use follower observations outside the chosen window as period growth", () => {
 const html = renderToStaticMarkup(<SocialAudiencePanel data={{...data, audienceHistory:[{day:"2026-09-01",followers:10},{day:"2026-11-15",followers:90}]}}/>);
 expect(html).not.toContain("Observed follower growth");
 expect(html).not.toContain("+80");
});
