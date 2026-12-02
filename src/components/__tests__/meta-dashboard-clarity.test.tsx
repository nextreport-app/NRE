import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { OverviewRow } from "@/lib/agency-overview";
import { MetaPerformanceDashboard } from "../meta-performance-dashboard";
import { MetaMonitoringSetup } from "../meta-monitoring-setup";
const current = {spend:100,impressions:10000,clicks:300,results:40,cpr:2.5,cpc:0.33,ctr:3};
const previous = {spend:200,impressions:10000,clicks:200,results:10,cpr:20,cpc:1,ctr:2};
const client = {id:'test',name:'Test account',linked:true,currency:'USD',timezone:'America/Chicago',performanceEnabled:true,performanceFresh:true,budgetFresh:false,emailEnabled:false,performance:{config:{performanceCustomStart:null},facts:{periodA:{startIso:'2026-11-24',endIso:'2026-11-30'},periodB:{startIso:'2026-11-17',endIso:'2026-11-23'},current,previous,empty:false,campaigns:[{id:'campaign',name:'Lead generation',objective:'WEBSITE LEADS',costLabel:'Cost per website lead',current,previous,comparableResults:true,signals:[]}]}}} as unknown as OverviewRow;
it('repeats the actual snapshot date windows in both main comparison sections',()=>{
 const html=renderToStaticMarkup(<MetaPerformanceDashboard client={client}/>);
 expect(html.match(/Nov 24 – Nov 30, 2026/g)?.length).toBeGreaterThanOrEqual(3);
 expect(html.match(/Nov 17 – Nov 23, 2026/g)?.length).toBeGreaterThanOrEqual(3);
 expect(html).toContain('America/Chicago');
});
it('groups qualified gains with green change badges and previous/current values',()=>{
 const html=renderToStaticMarkup(<MetaPerformanceDashboard client={client}/>);
 const gains=html.slice(html.indexOf('aria-label="Recent performance gains"'), html.indexOf('aria-label="Account metrics"'));
 expect(gains).toContain('What improved');
 expect(gains).toContain('nre-meta-gain-change');
 expect(gains).toContain('+300%');expect(gains).toContain('−87.5%');
 expect(gains.match(/<article/g)).toHaveLength(1);
 expect(gains).not.toContain('<summary');
});
it('does not celebrate saved stale performance as fresh gains',()=>{
 const html=renderToStaticMarkup(<MetaPerformanceDashboard client={{...client,performanceFresh:false}}/>);
 expect(html).not.toContain('Recent performance gains');
});
it('replaces first-load instructions once performance facts exist',()=>{
 const html=renderToStaticMarkup(<MetaMonitoringSetup client={client} busy={false} onEnable={()=>{}} onLinked={async()=>{}} onActivity={()=>{}}/>);
 expect(html).toContain('Performance data updated');expect(html).not.toContain('Load your first');expect(html).not.toContain('checkbox');
});
it('retains a first-load action without email preferences before facts exist',()=>{
 const html=renderToStaticMarkup(<MetaMonitoringSetup client={{...client,performance:null,performanceEnabled:false}} busy={false} onEnable={()=>{}} onLinked={async()=>{}} onActivity={()=>{}}/>);
 expect(html).toContain('Load your first performance comparison');expect(html).toContain('Enable &amp; load performance');expect(html).not.toContain('checkbox');
});
