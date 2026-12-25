import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {PerformanceUpdateControl,performanceIsRecent} from "../performance-update-control";
const checkedAt="2026-12-08T12:00:00Z";
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-08T12:01:00Z"))});afterEach(()=>vi.useRealTimers());
it("marks a successful recent view up to date without a blue actionable button",()=>{const html=renderToStaticMarkup(<PerformanceUpdateControl checkedAt={checkedAt} valid/>);expect(html).toContain("Up to date ✓");expect(html).toContain('disabled=""');expect(html).toContain("bg-emerald-50");expect(html).not.toContain("bg-dash-accent")});
it("requires explicit Update for staged changes even when the displayed view is fresh",()=>{const html=renderToStaticMarkup(<PerformanceUpdateControl checkedAt={checkedAt} valid dirty/>);expect(html).toContain("Changes not applied");expect(html).toContain(">Update</button>");expect(html).not.toContain('disabled=""')});
it("keeps errors and older results actionable and prevents a duplicate request while loading",()=>{expect(renderToStaticMarkup(<PerformanceUpdateControl checkedAt={checkedAt}/>)).toContain(">Update</button>");vi.advanceTimersByTime(5*60000);expect(renderToStaticMarkup(<PerformanceUpdateControl checkedAt={checkedAt} valid/>)).toContain("Up to date ✓");vi.advanceTimersByTime(26*60*60000);expect(renderToStaticMarkup(<PerformanceUpdateControl checkedAt={checkedAt} valid/>)).toContain(">Update</button>");const loading=renderToStaticMarkup(<PerformanceUpdateControl busy/>);expect(loading).toContain("Updating…");expect(loading).toContain('disabled=""')});
it("does not treat missing or future timestamps as a completed fresh result",()=>{expect(performanceIsRecent(null)).toBe(false);expect(performanceIsRecent("2026-12-09T00:00:00Z")).toBe(false);expect(performanceIsRecent(checkedAt)).toBe(true)});

it("shows a completed section as current and omits the retired dashboard-date action", async () => {
  const { MetaInsightDateRange } = await import("../meta-insight-date-range");
  const html = renderToStaticMarkup(<MetaInsightDateRange timezone="UTC" value={null} defaultPeriod={{startIso:"2026-12-01",endIso:"2026-12-07"}} checkedAt={checkedAt} onChange={()=>{}}/>);
  expect(html).toContain("Up to date ✓");
  expect(html).not.toContain("Changes not applied");
  expect(html).not.toContain("Use dashboard dates");
});

it("keeps section Update actionable for a changed campaign with unchanged dates",async()=>{
 const {MetaInsightDateRange}=await import("../meta-insight-date-range");
 const html=renderToStaticMarkup(<MetaInsightDateRange timezone="UTC" value={{start:"2026-12-01",end:"2026-12-07"}} dirty checkedAt={checkedAt} onChange={()=>{}}/>);
 expect(html).toContain("Changes not applied");expect(html).not.toContain("Up to date ✓");
});

it("identifies the dates behind the displayed totals while incoming dates are staged", () => {
  const displayedPeriod = { startIso: "2026-11-25", endIso: "2026-12-24" };
  const render = (dirty: boolean) => renderToStaticMarkup(
    <PerformanceUpdateControl valid dirty={dirty} checkedAt={checkedAt} displayedPeriod={displayedPeriod} />,
  );
  expect(render(true)).toContain("Changes not applied · Showing 2026-11-25 to 2026-12-24");
  expect(render(false)).not.toContain("Showing");
});
