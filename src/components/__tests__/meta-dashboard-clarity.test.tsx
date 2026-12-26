import { expect, it, vi } from "vitest";
vi.mock("next/navigation", async (original) => ({
  ...await original<typeof import("next/navigation")>(),
  useRouter: () => ({ push: vi.fn() }),
}));
import { renderToStaticMarkup } from "react-dom/server";
import type { OverviewRow } from "@/lib/agency-overview";
import { MetaPerformanceContent,MetaPerformanceDashboard as LiveMetaDashboard } from "../meta-performance-dashboard";
import { MetaMonitoringSetup } from "../meta-monitoring-setup";
const MetaPerformanceDashboard=({client}:{client:OverviewRow})=><MetaPerformanceContent client={client} sourceFacts={client.performance!.facts!} metricKeys={null} scope="Account totals" sourceCheckedAt={client.performance!.checkedAt}/>;
const current = {spend:100,impressions:10000,clicks:300,results:40,cpr:2.5,cpc:0.33,ctr:3};
const previous = {spend:200,impressions:10000,clicks:200,results:10,cpr:20,cpc:1,ctr:2};
const client = {id:'test',name:'Test account',linked:true,currency:'USD',timezone:'America/Chicago',performanceEnabled:true,performanceFresh:true,budgetFresh:false,emailEnabled:false,performance:{config:{performanceCustomStart:null},facts:{periodA:{startIso:'2026-11-24',endIso:'2026-11-30'},periodB:{startIso:'2026-11-17',endIso:'2026-11-23'},current,previous,empty:false,campaigns:[{id:'campaign',name:'Lead generation',objective:'WEBSITE LEADS',costLabel:'Cost per website lead',current,previous,comparableResults:true,signals:[]}]}}} as unknown as OverviewRow;
it('repeats the actual snapshot date windows in both main comparison sections',()=>{
 const html=renderToStaticMarkup(<MetaPerformanceDashboard client={client}/>);
 expect(html.match(/Nov 24 – Nov 30, 2026/g)?.length).toBeGreaterThanOrEqual(2);
 expect(html.match(/Nov 17 – Nov 23, 2026/g)?.length).toBeGreaterThanOrEqual(2);
 expect(html).toContain('America/Chicago');
});
it('starts with open account totals and shows each active campaign only once',()=>{
 const html=renderToStaticMarkup(<MetaPerformanceDashboard client={client}/>);
 expect(html).not.toContain('Performance summary');expect(html).not.toContain('Comparison summary');expect(html).not.toContain('Recent performance gains');
 expect(html.indexOf('aria-label="Account metrics"')).toBeLessThan(html.indexOf('aria-label="Campaign results"'));
 expect(html).toMatch(/<details[^>]*open=""[^>]*aria-label="Account metrics"/);
 expect(html.slice(html.indexOf('aria-label="Campaign results"'),html.indexOf('Daily performance trends')).match(/Lead generation/g)).toHaveLength(1);
 expect(html).toContain('+300%');expect(html).toContain('−87.5%');
});
it('does not celebrate saved stale performance as fresh gains',()=>{
 const html=renderToStaticMarkup(<MetaPerformanceDashboard client={{...client,performanceFresh:false}}/>);
 expect(html).not.toContain('Recent performance gains');
 expect(html).toContain('These are saved figures. Update before making decisions.');
});
it('replaces first-load instructions once performance facts exist',()=>{
 const html=renderToStaticMarkup(<MetaMonitoringSetup client={client} busy={false} onEnable={()=>{}} onLinked={async()=>{}} onActivity={()=>{}}/>);
 expect(html).not.toContain('Performance data updated');expect(html).not.toContain('Load your first');expect(html).not.toContain('checkbox');
});
it('retains a first-load action without email preferences before facts exist',()=>{
 const html=renderToStaticMarkup(<MetaMonitoringSetup client={{...client,performance:null,performanceEnabled:false}} busy={false} onEnable={()=>{}} onLinked={async()=>{}} onActivity={()=>{}}/>);
 expect(html).toContain('Load your first performance comparison');expect(html).toContain('Enable &amp; load performance');expect(html).not.toContain('checkbox');
});
it('hides zero selected-spend campaigns while retaining previous account activity',()=>{
 const idle={...client.performance!.facts!.campaigns[0],id:'idle',name:'Paused purchase campaign',current:{...current,spend:0,impressions:0,results:null,cpr:null}};
 const snapshot={...client.performance!,facts:{...client.performance!.facts!,campaigns:[...client.performance!.facts!.campaigns,idle]}};
 const html=renderToStaticMarkup(<MetaPerformanceDashboard client={{...client,performance:snapshot}}/>);
 expect(html).not.toContain('Paused purchase campaign');
 expect(html).not.toContain('campaigns shown');
 expect(html).not.toContain('account spend');
 expect(html).not.toContain('Review results and costs below.');
 expect(html).not.toContain('Lower costs are positive too.');
 expect(html.replace(/<[^>]*>/g,'')).toContain('Last 7 days vs previous 7 days');
 expect(html).not.toContain('Highlighted figures show the selected period.');
});
it('colors decreased spend red without reversing the meaning of lower acquisition costs',()=>{
 const html=renderToStaticMarkup(<MetaPerformanceDashboard client={client}/>);
 expect(html).toMatch(/title="Spend change, not a performance rating"[^>]*class="[^"]*text-red-400/);
 expect(html).toContain('−87.5%');
});
it('distinguishes comparisons and new insight sections without redundant summaries',()=>{
 const html=renderToStaticMarkup(<MetaPerformanceDashboard client={client}/>);
 expect(html.match(/nre-meta-section-icon/g)).toHaveLength(5);
 expect(html).toContain('nre-meta-section-heading');
 expect(html).not.toContain('What improved');
 expect(html).not.toContain('Highlighted figures show the selected period.');
 expect(html).toContain('Selected period');expect(html).toContain('Previous period');
 expect(html).toContain('aria-label="Metric comparisons"');
});
it('retains every spending campaign without a selected highlights subset',()=>{
 const campaigns=Array.from({length:8},(_,index)=>({...client.performance!.facts!.campaigns[0],id:`campaign-${index}`,name:`Distinct campaign ${index}`}));
 const html=renderToStaticMarkup(<MetaPerformanceDashboard client={{...client,performance:{...client.performance!,facts:{...client.performance!.facts!,campaigns}}}}/>);
 expect(html.slice(html.indexOf('aria-label="Campaign results"'),html.indexOf('Daily performance trends')).match(/<article/g)).toHaveLength(8);
 for(const campaign of campaigns) expect(html.slice(html.indexOf('aria-label="Campaign results"'),html.indexOf('Daily performance trends')).split(campaign.name)).toHaveLength(2);
 expect(html).not.toContain('Recent performance gains');
});
it('explains an empty current-period campaign list without restoring the summary',()=>{
 const campaigns=[{...client.performance!.facts!.campaigns[0],current:{...current,spend:0,impressions:0,results:null,cpr:null}}];
 const html=renderToStaticMarkup(<MetaPerformanceDashboard client={{...client,performance:{...client.performance!,facts:{...client.performance!.facts!,campaigns}}}}/>);
 expect(html).toContain('No campaigns had spend in the selected period.');
 expect(html).toContain('Account totals');expect(html).not.toContain('Comparison summary');
 expect(html.slice(html.indexOf('aria-label="Campaign results"'),html.indexOf('Daily performance trends'))).not.toContain('<article');
});
it('orders account totals, campaigns by spend, daily trends and optional explorers last',()=>{
 const source=client.performance!.facts!,base=source.campaigns[0];
 const facts={...source,campaigns:[{...base,id:'1',name:'Lower spend',current:{...base.current,spend:10}},{...base,id:'2',name:'Higher spend',current:{...base.current,spend:500}}]};
 const html=renderToStaticMarkup(<MetaPerformanceContent client={client} sourceFacts={facts} metricKeys={null} scope="Account totals" sourceCheckedAt={client.performance!.checkedAt} renderCampaignDetails={id=><span>Details for {id}</span>}/>);
 expect(html.indexOf('aria-label="Account metrics"')).toBeLessThan(html.indexOf('aria-label="Campaign results"'));
 expect(html.indexOf('Lower spend')).toBeLessThan(html.indexOf('Daily performance trends'));
 expect(html.indexOf('Daily performance trends')).toBeLessThan(html.indexOf('Platforms &amp; placements'));
 expect(html).toContain('Trend campaign');expect(html).toContain('All campaigns (combined)');
 expect(html.indexOf('Higher spend')).toBeLessThan(html.indexOf('Lower spend'));
 const campaignHtml=html.slice(html.indexOf('aria-label="Campaign results"'));
 expect(campaignHtml.indexOf('Details for 2')).toBeLessThan(campaignHtml.indexOf('Lower spend'));
 expect(html.indexOf('Lower spend')).toBeLessThan(html.indexOf('Platforms &amp; placements'));
 expect(html.indexOf('Platforms &amp; placements')).toBeLessThan(html.indexOf('Creative explorer'));
 expect(html).not.toContain('Refresh this section');expect(html).not.toContain('Search creatives');
});

it('places date controls after campaign selection, including before the first data load',()=>{const html=renderToStaticMarkup(<LiveMetaDashboard client={client} dateControls={<section>DATE CONTROLS</section>}/>);expect(html.indexOf('Select campaigns to compare')).toBeLessThan(html.indexOf('DATE CONTROLS'));const unloaded={...client,performance:null} as OverviewRow;expect(renderToStaticMarkup(<LiveMetaDashboard client={unloaded} dateControls={<section>DATE CONTROLS</section>}/>)).toContain('DATE CONTROLS');});
it('combines campaigns and dates under one Show performance action', async()=>{
 const {DecisionSettingsPanel}=await import('../performance-decision-controls');
 const c={...client,comparison:{days:30 as const,customStart:"",customEnd:""},performance:{...client.performance!,checkedAt:'2026-12-03T00:00:00.000Z'}};
 const html=renderToStaticMarkup(<LiveMetaDashboard client={c} dateControls={({beforeSave,busy,disabled,resetControl})=><DecisionSettingsPanel client={c} busy={busy} unified beforeSave={beforeSave} selectionDisabled={disabled} resetControl={resetControl} save={async()=>true}/>}/>);
 expect(html.match(/type="submit"/g)).toHaveLength(1);
 expect(html).not.toContain('Analyze performance');expect(html).not.toContain('Refresh data');
 expect(html.indexOf('Campaign selection')).toBeLessThan(html.indexOf('Comparison controls'));
 expect(html.indexOf('Reset selections')).toBeLessThan(html.indexOf('Comparison controls'));
 expect(html).not.toContain('Selections and dates remembered');

 expect(html).not.toContain('Rolling ranges update automatically about hourly');
});
it('keeps one concise summary in each objective campaign card',()=>{
 const base=client.performance!.facts!.campaigns[0];
 const campaigns=[{...base,name:'Form campaign',objective:'META FORM LEADS',costLabel:'Cost per meta form lead'},{...base,id:'traffic',name:'Traffic campaign',objective:'LINK CLICKS',costLabel:'Cost per link click'}];
 const html=renderToStaticMarkup(<MetaPerformanceDashboard client={{...client,performance:{...client.performance!,facts:{...client.performance!.facts!,campaigns}}}}/>);
 const comparisons=html.slice(html.indexOf('aria-label="Campaign results"'));
 expect(comparisons).toContain('meta form leads');expect(comparisons).toContain('link clicks');
 expect(comparisons.match(/Campaign summary/g)).toHaveLength(2);
 expect(html).not.toContain('Campaign highlights');
});

it('keeps insight paragraphs inside campaign cards and removes the retired sections',()=>{
 const html=renderToStaticMarkup(<MetaPerformanceDashboard client={client}/>);
 expect(html).toContain('Campaign summary');
 expect(html.indexOf('Campaign summary')).toBeGreaterThan(html.indexOf('aria-label="Campaign results"'));
 for(const text of ['Performance insights','Experiments &amp; business outcomes','Funnel playbook','Instant Form Leads'])expect(html).not.toContain(text);
});

it("does not mount campaign analysis or an impossible retry without campaigns", () => {
  const snapshot = { ...client.performance!, facts: { ...client.performance!.facts!, campaigns: [], empty: true } };
  const html = renderToStaticMarkup(<MetaPerformanceDashboard client={{...client, performance: snapshot}}/>);
  expect(html).toContain("No campaigns had spend");
  expect(html).toContain("Change the Meta Ads date range");
  expect(html).not.toContain("Daily performance trends");
  expect(html).not.toContain("Creative explorer");
});
