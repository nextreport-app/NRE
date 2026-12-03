"use client";
import {useEffect,useRef,useState} from 'react';
import type {MetaAnalysisKind} from '@/lib/meta-api';
import type {AnalysisResponse} from '@/lib/performance-monitor/analysis';
import {searchDateRange} from '@/lib/search-console/presentation';
import {CustomizationIcon} from './meta-customization-summary';
import {MetaDailyTrend} from './meta-daily-trend';
import {MetaPlacementComparison} from './meta-placement-comparison';
import {MetaCreativeExplorer} from './meta-creative-explorer';
const button='nre-meta-insight-action min-h-11 cursor-pointer rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm font-semibold text-dash-accent disabled:cursor-not-allowed disabled:opacity-50';
const names:Record<MetaAnalysisKind,{title:string;description:string;icon:'metrics'|'adset'|'ad'}>={trends:{title:'Daily performance trends',description:'See when performance changed.',icon:'metrics'},placements:{title:'Platforms & placements',description:'Compare where your ads delivered results.',icon:'adset'},creatives:{title:'Creative explorer',description:'Compare ad copy and creative performance.',icon:'ad'}};
export function MetaPerformanceInsights({clientId,currency,timezone,checkedAt,campaignIds,metricKeys,sourceCurrent,campaigns=[],kinds=["trends","placements","creatives"]}:{clientId:string;currency:string;timezone:string;checkedAt:string|undefined;campaignIds:string[]|null;metricKeys:string[]|null;sourceCurrent:boolean;kinds?:MetaAnalysisKind[];campaigns?:{id:string;name:string}[]}) {
  const scope=campaignIds===null?'All campaigns':`${campaignIds.length} selected ${campaignIds.length===1?'campaign':'campaigns'}`;
  return <div className="space-y-3">{kinds.map(kind=><AnalysisPanel key={`${clientId}:${checkedAt}:${JSON.stringify(campaignIds)}:${kind}`} kind={kind} clientId={clientId} checkedAt={checkedAt} campaignIds={campaignIds} currency={currency} timezone={timezone} metricKeys={metricKeys} scope={scope} campaigns={campaigns} enabled={sourceCurrent&&!!checkedAt}/>)}</div>;
}
function AnalysisPanel({kind,clientId,checkedAt,campaignIds,currency,timezone,metricKeys,scope,campaigns,enabled}:{kind:MetaAnalysisKind;clientId:string;checkedAt:string|undefined;campaignIds:string[]|null;currency:string;timezone:string;metricKeys:string[]|null;scope:string;campaigns:{id:string;name:string}[];enabled:boolean}) {
  const [open,setOpen]=useState(kind==='trends'),[page,setPage]=useState(0),[metricKey,setMetricKey]=useState(''),[attempt,setAttempt]=useState(0),[trendCampaignId,setTrendCampaignId]=useState('');
  const cache=useRef(new Map<string,AnalysisResponse>());
  const [state,setState]=useState<{key:string;data:AnalysisResponse|null;busy:boolean;error:string}>({key:'',data:null,busy:false,error:''});
  const trendCampaign=kind==='trends'?campaigns.find(campaign=>campaign.id===trendCampaignId):undefined;
  const body=JSON.stringify({kind,campaignIds:trendCampaign?[trendCampaign.id]:campaignIds,checkedAt,...(kind==='creatives'?{page}:{})});
  const data=state.key===body?state.data:null,busy=enabled&&open&&(state.key!==body||state.busy),error=state.key===body?state.error:'';
  useEffect(()=>{
    if(!open||!enabled)return;
    const controller=new AbortController();let active=true;
    async function load(){
      setState({key:body,data:null,busy:true,error:''});
      try {
        let result=cache.current.get(body);
        if(!result){const response=await fetch(`/api/clients/${encodeURIComponent(clientId)}/performance-insights`,{method:'POST',headers:{'Content-Type':'application/json'},body,signal:controller.signal});const value=await response.json();if(!response.ok)throw Error(value.error??'This analysis could not load.');if(value.kind!==kind||value.sourceCheckedAt!==checkedAt||!Array.isArray(value.metrics)||!Array.isArray(value.warnings)||(kind==='trends'&&(!Array.isArray(value.current)||!Array.isArray(value.previous)))||(kind==='placements'&&(!Array.isArray(value.buckets)||!Array.isArray(value.platforms)))||(kind==='creatives'&&!Array.isArray(value.creatives)))throw Error('The comparison changed. Refresh the dashboard and retry.');result=value as AnalysisResponse;cache.current.set(body,result);}
        if(active)setState({key:body,data:result,busy:false,error:''});
      }catch(e){if(active)setState({key:body,data:null,busy:false,error:e instanceof Error?e.message:'This analysis could not load.'});}
    }
    void load();return()=>{active=false;controller.abort();};
  },[open,enabled,body,clientId,kind,checkedAt,attempt]);
  const catalog=(data?.metrics??[]).filter(metric=>metricKeys===null||metricKeys.includes(metric.family)),metric=catalog.find(metric=>metric.key===metricKey)??catalog.find(metric=>metric.family==='results'&&(kind!=='placements'||data?.platforms?.some(row=>row.current[metric.key]!=null)))??catalog[0],copy=names[kind];
  function refresh(){cache.current.clear();setAttempt(value=>value+1);}
  return <details open={open} onToggle={event=>setOpen(event.currentTarget.open)} className="nre-meta-section nre-meta-insights rounded-2xl border border-dash-border bg-dash-bg p-3 sm:p-4">
    <summary className="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden"><span aria-hidden="true" className="nre-meta-section-icon"><CustomizationIcon kind={copy.icon}/></span><span className="min-w-0 flex-1"><span className="block text-lg font-bold sm:text-xl">{copy.title}</span><span className="mt-1 block text-sm text-dash-ink-secondary">{copy.description}</span></span><span aria-hidden="true" className="text-lg">{open?'−':'+'}</span></summary>
    {open&&<div className="mt-3">
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm font-medium text-dash-ink-secondary">{kind==='trends'?(trendCampaign?`Campaign: ${trendCampaign.name}`:`Combined daily totals · ${scope}`):scope}</p></div>
      {kind==='trends'&&<label className="mt-3 flex flex-wrap items-center gap-2 text-sm font-medium">Trend campaign<select aria-label="Trend campaign" disabled={!enabled} value={trendCampaign?.id??''} onChange={event=>setTrendCampaignId(event.target.value)} className="w-full rounded-lg border border-dash-border bg-dash-card px-3 py-2 sm:max-w-lg"><option value="">{campaignIds===null?'All campaigns (combined)':'All selected campaigns (combined)'}</option>{campaigns.map(campaign=><option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}</select></label>}
      {kind==='trends'&&<p className="mt-2 text-xs text-dash-ink-secondary">Campaign choice affects this chart only.</p>}
      {!enabled&&<p className="mt-3 text-sm">Refresh the dashboard comparison before loading these insights.</p>}
      {busy&&<p role="status" className="mt-4 text-sm">Loading {copy.title.toLowerCase()}…</p>}
      {error&&<div role="alert" className="mt-4 text-sm text-dash-error">{error} <button type="button" className={`${button} ml-2`} onClick={refresh}>Retry</button></div>}
      {data&&<>
        <div className="my-3 flex flex-wrap gap-x-6 gap-y-2 rounded-lg border border-dash-border bg-dash-card p-2.5"><p className="text-sm"><span className="mr-2 text-dash-ink-secondary">Selected period</span><strong className="text-sm font-semibold">{searchDateRange(data.periodA)}</strong></p><p className="text-sm"><span className="mr-2 text-dash-ink-secondary">Previous period</span><strong className="text-sm font-semibold">{searchDateRange(data.periodB)}</strong></p></div>
        {kind!=='creatives'&&catalog.length>0&&<label className="flex flex-wrap items-center gap-2 text-sm font-medium">Comparison metric<select aria-label={`${copy.title} metric`} value={metric.key} onChange={event=>setMetricKey(event.target.value)} className="w-full rounded-lg border border-dash-border bg-dash-card px-3 py-2 sm:w-64">{catalog.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}</select></label>}
        {kind!=='creatives'&&!catalog.length&&<p className="mt-3 text-sm">No chart metrics match your customization. Choose spend, impressions, link clicks or objective results above.</p>}
        {kind==='trends'&&metric&&<MetaDailyTrend data={data} metric={metric} currency={currency} compact/>}
        {kind==='placements'&&metric&&<MetaPlacementComparison data={data} metric={metric} currency={currency} metrics={catalog}/>}
        {kind==='creatives'&&<><p className="mt-3 text-xs text-dash-ink-secondary">Ordered by selected-period spend. Results follow each ad set’s current goal; historical settings may differ.</p><MetaCreativeExplorer data={data} currency={currency} metricKeys={metricKeys}/><nav aria-label="Creative explorer pages" className="mt-4 flex flex-wrap items-center justify-between gap-3"><span className="text-sm">Page {(data.page??0)+1} of {data.pages} · {data.total} spending ads</span><div className="flex gap-2"><button type="button" className={button} disabled={(data.page??0)===0} onClick={()=>setPage((data.page??0)-1)}>Previous</button><button type="button" className={button} disabled={(data.page??0)+1>=(data.pages??1)} onClick={()=>setPage((data.page??0)+1)}>Next</button></div></nav></>}
        {data.warnings.map(warning=><p key={warning} className="mt-3 text-sm text-amber-400">{warning}</p>)}
        <p className="mt-4 text-xs text-dash-ink-secondary">{timezone} · Live data fetched {new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:timezone}).format(new Date(data.fetchedAt))}</p>
      </>}
    </div>}
  </details>;
}
