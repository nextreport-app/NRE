import {expect,it}from"vitest";
import{renderToStaticMarkup}from"react-dom/server";
import{SearchConsoleTrend}from"../search-console-trend";
import type{GscSnapshot}from"@/lib/search-console/model";
const data={days:30,currentPeriod:{startIso:"2026-11-01",endIso:"2026-11-30"},trend:[{name:"2026-11-01",clicks:0,impressions:0},{name:"2026-11-02",clicks:2,impressions:15},{name:"2026-11-04",clicks:3,impressions:30}]}as GscSnapshot;
it("defaults to daily clicks and impressions across the selected range with separate scales",()=>{
 const html=renderToStaticMarkup(<SearchConsoleTrend data={data}/>);
 expect(html).toContain("Daily clicks and impressions");expect(html).toContain('value="combined" selected=""');expect(html).toContain("left scale");expect(html).toContain("right scale");expect(html).toContain("Nov 30");expect(html).toContain("0 clicks, 0 impressions");
});
it("keeps missing days as gaps in both series rather than drawing invented values",()=>{
 const html=renderToStaticMarkup(<SearchConsoleTrend data={data}/>);
 expect(html.match(/data-series="clicks"/g)).toHaveLength(2);expect(html.match(/data-series="impressions"/g)).toHaveLength(2);
});

it("keeps isolated daily rows visible without joining across missing dates", () => {
  const html = renderToStaticMarkup(<SearchConsoleTrend data={data} />);
  expect(html).toContain('stroke-dasharray="6 4"');
  expect(html).not.toMatch(/<circle[^>]+ r="0"/);
  expect(html).toContain("arrow keys");
});

it("omits pointer instructions when there are no daily points", () => {
  const html = renderToStaticMarkup(<SearchConsoleTrend data={{ ...data, trend: [] }} />);
  expect(html).toContain("No daily rows reported");
  expect(html).not.toContain("Tap a point");
});
