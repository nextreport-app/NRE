import { z } from "zod";
import type { CampaignPerformance, PerformanceFacts, PeriodMetrics } from "./facts";
import { accountHighlightMetrics, remainingAccountMetrics, campaignComparisonMetrics, type DashboardMetric } from "./dashboard-metrics";
export const dashboardFiltersSchema = z.object({campaignIds:z.array(z.string().min(1).max(200)).min(1).max(100).nullable(),metricKeys:z.array(z.string().min(1).max(100)).min(1).max(100).nullable()}).strict();
export type DashboardFilters = z.infer<typeof dashboardFiltersSchema>;
export const savedViewSchema=z.object({id:z.string().uuid(),name:z.string().trim().min(1).max(70),filters:dashboardFiltersSchema}).strict();
export type DashboardView=z.infer<typeof savedViewSchema>;
export const campaignKey=(c:CampaignPerformance)=>c.id ?? `name:${c.name}`;
export const metricFamily=(key:string)=>key.split(":")[0];
export function metricCatalog(facts:PerformanceFacts) {
 const seen=new Map<string,string>();
 for(const metric of [...accountHighlightMetrics(facts),...remainingAccountMetrics(facts),...facts.campaigns.flatMap(campaignComparisonMetrics)]) {
  const key=metricFamily(metric.key);seen.set(key,key==='results'?'Primary objective results':key==='cpr'?'Cost per primary result':metric.label);
 }
 return [...seen].map(([key,label])=>({key,label}));
}
export const includeMetric=(m:DashboardMetric,keys:string[]|null)=>keys===null||keys.includes(metricFamily(m.key));
export function validateSelection(facts:PerformanceFacts,filters:DashboardFilters) {
 const available=new Set(facts.campaigns.map(campaignKey));
 if(filters.campaignIds?.some(id=>!available.has(id)))throw Error("Some selected campaigns are no longer in this comparison. Review the selection.");
 const metrics=new Set(metricCatalog(facts).map(m=>m.key));
 if(filters.metricKeys?.some(key=>!metrics.has(key)))throw Error("Some selected metrics are unavailable in this comparison. Review the selection.");
}
/** Add only additive counts. Unique reach is supplied by Meta, never summed. */
export function selectedCampaignFacts(facts:PerformanceFacts,ids:string[]):PerformanceFacts {
 const chosen=new Set(ids),campaigns=facts.campaigns.filter(c=>chosen.has(campaignKey(c)));
 if(campaigns.length!==chosen.size||new Set(campaigns.map(campaignKey)).size!==chosen.size||!campaigns.length)throw Error("Choose campaigns from the current comparison.");
 const period=(key:'current'|'previous'):PeriodMetrics=>{
  const sum=(field:keyof PeriodMetrics)=>campaigns.every(c=>c[key][field]!=null||(c[key].spend===0&&c[key].impressions===0))?campaigns.reduce((n,c)=>n+(c[key][field]??0),0):null;
  const spend=campaigns.reduce((n,c)=>n+c[key].spend,0),impressions=campaigns.reduce((n,c)=>n+c[key].impressions,0),clicks=sum('clicks'),linkClicks=sum('linkClicks');
  const landingPageViews=sum('landingPageViews');
  return {spend,impressions,clicks,ctr:clicks!=null&&impressions>0?clicks/impressions*100:null,cpc:clicks!=null&&clicks>0?spend/clicks:null,linkClicks,linkCpc:linkClicks!=null&&linkClicks>0?spend/linkClicks:null,results:null,cpr:null,reach:campaigns.length===1?campaigns[0][key].reach??null:null,landingPageViews,landingPageCost:landingPageViews!=null&&landingPageViews>0?spend/landingPageViews:null,addToCart:sum('addToCart'),initiateCheckout:sum('initiateCheckout'),purchaseValue:sum('purchaseValue')};
 };
 return {...facts,campaigns,current:period('current'),previous:period('previous'),empty:!campaigns.some(c=>c.current.spend>0)};
}
export function parseDashboardViews(raw:string|null,accountId:string|null):DashboardView[] {
 if(!raw)return[];
 const parsed=z.object({accountId:z.string(),views:z.array(savedViewSchema).max(20)}).safeParse(JSON.parse(raw));
 if(!parsed.success)throw Error('Saved views could not load.');
 return parsed.data.accountId.replace(/^act_/,'')===accountId?.replace(/^act_/,'')?parsed.data.views:[];
}
