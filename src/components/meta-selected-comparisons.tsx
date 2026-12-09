"use client";
import {loadMetaDrilldown} from '@/lib/meta-section-preparation';
import {usePerformanceCache} from './performance-cache-provider';
import {useEffect,useState} from 'react';
import type {DashboardCustomization} from '@/lib/performance-monitor/customization';
import type {DrilldownResponse} from '@/lib/performance-monitor/drilldown';
import {PerformanceUpdateControl} from './performance-update-control';
import {searchDateRange} from '@/lib/search-console/presentation';
import {MetaSelectedEntities} from './meta-selected-entities';
const button='min-h-11 cursor-pointer rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm font-semibold text-dash-accent disabled:cursor-not-allowed disabled:opacity-50';
type Group={level:'adset'|'ad';campaignId:string;adsetId?:string;ids:string[];names:string[]};
export function MetaSelectedComparisons({clientId,currency,timezone,checkedAt,value,campaignId}:{clientId:string;currency:string;timezone:string;checkedAt:string;value:DashboardCustomization;campaignId?:string}) {
  const Heading=campaignId?'h5':'h3';
  const groups:Group[]=[];
  for(const [level,rows]of [['adset',value.adsets],['ad',value.ads]]as const)for(const row of rows){if(campaignId&&row.campaignId!==campaignId)continue;const adsetId='adsetId'in row?row.adsetId:undefined;let group=groups.find(group=>group.level===level&&group.campaignId===row.campaignId&&group.adsetId===adsetId);if(!group){group={level,campaignId:row.campaignId,adsetId,ids:[],names:[]};groups.push(group);}group.ids.push(row.id);group.names.push(row.name);}
  return <>{(['adset','ad']as const).map(level=>{const selected=groups.filter(group=>group.level===level);return selected.length>0&&<section key={level} aria-label={level==='adset'?'Selected ad-set data':'Selected ad data'} className={campaignId?"nre-meta-campaign-detail mt-4 border-t border-dash-border pt-3":"nre-meta-section mt-6 rounded-2xl border border-dash-border bg-dash-bg p-4 sm:p-5"}><Heading className={campaignId?"flex items-center gap-2 text-base font-semibold":"nre-meta-section-heading"}><span aria-hidden="true" className="nre-meta-section-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="18" height="18" rx="3"/>{level==='adset'?<path d="M3 9h18M9 9v12"/>:<><path d="m10 8 6 4-6 4z"/></>}</svg></span>{level==='adset'?'Ad-set performance':'Ad performance'}</Heading>{selected.map(group=><SelectedGroup key={`${checkedAt}:${group.level}:${group.campaignId}:${group.adsetId}:${[...group.ids].sort().join(',')}`} group={group} clientId={clientId} currency={currency} timezone={timezone} checkedAt={checkedAt} metricKeys={value.filters.metricKeys} nested={!!campaignId}/>)}</section>;})}</>;
}
function SelectedGroup({group,clientId,currency,timezone,checkedAt,metricKeys,nested=false}:{group:Group;clientId:string;currency:string;timezone:string;checkedAt:string;metricKeys:string[]|null;nested?:boolean}) {
  const cache=usePerformanceCache();
  const [data,setData]=useState<DrilldownResponse|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(true),[attempt,setAttempt]=useState(0);
  const [selection]=useState(group);
  useEffect(()=>{
    let active=true;
    async function load(){
      setBusy(true);setError('');
      try {
        const result=await loadMetaDrilldown(cache.owner,clientId,{campaignId:selection.campaignId,level:selection.level,...(selection.adsetId?{adsetId:selection.adsetId}:{}),entityIds:selection.ids,checkedAt,selectedPeriodOnly:true});
        if(result.sourceCheckedAt!==checkedAt||result.campaignId!==selection.campaignId||result.level!==selection.level||(selection.adsetId&&result.adsetId!==selection.adsetId)||!Array.isArray(result.entities)||new Set(result.entities.map((row:{id:string})=>row.id)).size!==result.entities.length||result.entities.some((row:{id:string})=>!selection.ids.includes(row.id)))throw Error('The comparison changed. Refresh and try again.');
        if(active)setData(result);
      }catch(e){if(active)setError(e instanceof Error?e.message:'Selected data could not load.');}finally{if(active)setBusy(false);}
    }
    void load();return()=>{active=false;};
  },[clientId,checkedAt,attempt,selection,cache.owner]);
  return <div className="mt-4 rounded-xl border border-dash-border bg-dash-card p-3 sm:p-4">
    {data&&!nested&&<header><h4 className="break-words text-lg font-bold">{data.campaignName}{selection.level==='ad'&&` · ${data.adsetName}`}</h4><div className="my-3 grid gap-3 rounded-lg border border-dash-border p-3 sm:grid-cols-2"><p className="text-base"><span className="block text-sm text-dash-ink-secondary">Selected period</span><strong>{searchDateRange(data.periodA)}</strong></p></div><p className="text-sm text-dash-ink-secondary">{timezone} · Fetched {new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:timezone}).format(new Date(data.checkedAt))}</p></header>}
    {data&&nested&&<p className="mb-3 text-sm text-dash-ink-secondary">Selected period · {searchDateRange(data.periodA)}</p>}
    <div className="mb-3"><PerformanceUpdateControl busy={busy} valid={!!data&&!error} checkedAt={data?.checkedAt} onClick={()=>setAttempt(v=>v+1)}/></div>
    {busy&&<p role="status" className="nre-no-print text-sm">Loading selected {selection.level==='ad'?'ads':'ad sets'}…</p>}
    {error&&<div role="alert" className="nre-no-print mt-3 text-sm text-dash-error">{error} <button type="button" className={button} disabled={busy} onClick={()=>setAttempt(value=>value+1)}>Retry</button></div>}
    {data&&<>{data.warnings.map(warning=><p key={warning} className="mt-2 text-sm text-amber-400">{warning}</p>)}{data.entities.length<selection.ids.length&&<p className="mt-3 text-sm text-dash-ink-secondary">Some selected items have no spend in this period and are hidden.</p>}<MetaSelectedEntities data={data} keys={metricKeys} currency={currency}/></>}
    {!data&&!busy&&<p className="mt-2 break-words text-sm text-dash-ink-secondary">Selected: {selection.names.join(', ')}</p>}
  </div>;
}
