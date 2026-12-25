import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DateRangePicker } from "../date-range-picker";
import { SocialContentBrief } from "../social/content-brief";
import { WebsiteDetailTable } from "../website-detail-table";

const range = { startIso: "2026-12-25", endIso: "2026-12-31" };
function dates(displayedPeriod: typeof range) {
  return renderToStaticMarkup(
    <DateRangePicker value={range} maxIso={range.endIso}
      displayedPeriod={displayedPeriod} onApply={() => {}} />,
  );
}

it("distinguishes an older snapshot from the requested dates", () => {
  const html = dates({ startIso: "2026-12-18", endIso: "2026-12-24" });
  expect(html).toContain("25 Dec 2026 – 31 Dec 2026");
  expect(html).toContain("Showing saved data for 18 Dec 2026 – 24 Dec 2026");
  expect(dates(range)).not.toContain("Showing saved data");
});

it.each(["date", "page"] as const)("makes wide GA4 %s results keyboard accessible", kind => {
  const html = renderToStaticMarkup(
    <WebsiteDetailTable rows={[{ date: "20261231", name: "/sample", sessions: 0 }]} kind={kind} />,
  );
  expect(html).toMatch(/role="region" aria-label="[^"]+" tabindex="0"/i);
});

it("separates a failed social read from a selection with no posts", () => {
  const brief = (loadFailed: boolean) => renderToStaticMarkup(
    <SocialContentBrief items={[]} platform="facebook" propertyId="test"
      hasMore={false} partial={false} loadFailed={loadFailed} />,
  );
  expect(brief(true)).toContain("Posts could not load");
  expect(brief(true)).not.toContain("No posts to compare");
  expect(brief(false)).toContain("No posts to compare");
  expect(brief(false)).toContain('href="#content-explorer"');
});
