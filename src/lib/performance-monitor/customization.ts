import {z} from 'zod';
import {dashboardFiltersSchema, campaignKey, metricCatalog, type DashboardFilters} from './explorer';
import type {PerformanceFacts} from './facts';
const id = z.string().regex(/^\d+$/).max(40);
const adset = z.object({id, campaignId:id, name:z.string().max(500)}).strict();
const ad = adset.extend({adsetId:id, adsetName:z.string().max(500)});
export const customizationSchema = z.object({
  filters:dashboardFiltersSchema,
  adsets:z.array(adset).max(50),
  ads:z.array(ad).max(50),
}).strict().refine(value => new Set(value.adsets.map(row=>row.id)).size===value.adsets.length && new Set(value.ads.map(row=>row.id)).size===value.ads.length && (value.filters.campaignIds===null||new Set(value.filters.campaignIds).size===value.filters.campaignIds.length) && (value.filters.metricKeys===null||new Set(value.filters.metricKeys).size===value.filters.metricKeys.length) && value.ads.every(ad=>value.adsets.some(set=>set.id===ad.adsetId&&set.campaignId===ad.campaignId)), 'Choose unique items from their selected parents.');
export type DashboardCustomization = z.infer<typeof customizationSchema>;
export type SelectedAdset = DashboardCustomization['adsets'][number];
export type SelectedAd = DashboardCustomization['ads'][number];
export const defaultCustomization = ():DashboardCustomization=>({filters:{campaignIds:null,metricKeys:null},adsets:[],ads:[]});
export function readCustomization(raw:string|null, accountId:string|null):DashboardCustomization|null {
  if(!raw)return null;
  const value=JSON.parse(raw);
  if(typeof value.accountId!=='string'||value.accountId.replace(/^act_/,'')!==accountId?.replace(/^act_/,''))return null;
  if(!value.customization)return null;
  return customizationSchema.parse(value.customization);
}
/** New dates can remove campaigns/metrics. Never broaden a saved explicit campaign selection to All. */
export function reconcileCustomization(value:DashboardCustomization,facts:PerformanceFacts):DashboardCustomization {
  const ids=new Set(facts.campaigns.filter(row=>row.current.spend>0).map(campaignKey));
  const campaignIds=value.filters.campaignIds?.filter(id=>ids.has(id))??null;
  const selected=new Set(campaignIds??ids),catalog=new Set(metricCatalog(facts).map(row=>row.key));
  const metricKeys=value.filters.metricKeys===null?null:value.filters.metricKeys.filter(key=>catalog.has(key));
  return {filters:{campaignIds,metricKeys:metricKeys?.length===0?null:metricKeys},adsets:value.adsets.filter(row=>selected.has(row.campaignId)),ads:value.ads.filter(row=>selected.has(row.campaignId))};
}
export function withCampaigns(value:DashboardCustomization, campaignIds:DashboardFilters['campaignIds']):DashboardCustomization {
  return {...value,filters:{...value.filters,campaignIds},adsets:value.adsets.filter(row=>campaignIds===null||campaignIds.includes(row.campaignId)),ads:value.ads.filter(row=>campaignIds===null||campaignIds.includes(row.campaignId))};
}
