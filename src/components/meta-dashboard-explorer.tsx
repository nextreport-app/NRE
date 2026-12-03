"use client";
import Link from 'next/link';
import {useEffect,useEffectEvent,useRef,useState,type ReactNode} from 'react';
import type {OverviewRow} from '@/lib/agency-overview';
import type {PerformanceFacts} from '@/lib/performance-monitor/facts';
import {campaignKey,metricCatalog,validateSelection} from '@/lib/performance-monitor/explorer';
import {defaultCustomization,reconcileCustomization,withCampaigns,type DashboardCustomization} from '@/lib/performance-monitor/customization';
import {MetaHierarchySelection} from './meta-hierarchy-selection';
import {MetaSelectedComparisons} from './meta-selected-comparisons';
import {CustomizationIcon,MetaCustomizationSummary} from './meta-customization-summary';
const secondary='cursor-pointer inline-flex min-h-11 items-center justify-center rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm font-semibold text-dash-accent hover:border-dash-accent disabled:opacity-50 disabled:cursor-not-allowed';
const primary='cursor-pointer inline-flex min-h-11 items-center justify-center rounded-lg bg-dash-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed';
const input='w-full rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm';
const equal=(a:unknown,b:unknown)=>JSON.stringify(a,(_,value)=>Array.isArray(value)?[...value].sort():value)===JSON.stringify(b,(_,value)=>Array.isArray(value)?[...value].sort():value);
export function MetaDashboardExplorer({client:c,children}:{client:OverviewRow;children:(facts:PerformanceFacts,metricKeys:string[]|null,scope:string,sourceCheckedAt?:string)=>ReactNode}){
 const source=c.performance!.facts!,request=useRef(0),lifecycle=useRef({active:true});
 const [draft,setDraft]=useState<DashboardCustomization>(defaultCustomization),[applied,setApplied]=useState<DashboardCustomization>(defaultCustomization),[facts,setFacts]=useState(source),[checkedAt,setCheckedAt]=useState(c.performance!.checkedAt),[search,setSearch]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(true),[preferencesFailed,setPreferencesFailed]=useState(false),[restoreAttempt,setRestoreAttempt]=useState(0);
 const catalog=metricCatalog(source),available=source.campaigns.filter(campaign=>campaign.current.spend>0),dirty=!equal(draft,applied),scope=applied.filters.campaignIds===null?'Account totals':'Selected campaigns totals';
 const base=`/api/clients/${encodeURIComponent(c.id)}`;
 const restoreCustomization=useEffectEvent(async(value:DashboardCustomization)=>{const next=reconcileCustomization(value,source);setDraft(next);await apply(next,false,false);});
 useEffect(()=>{
  let active=true;const state=lifecycle.current;state.active=true;
  fetch(`${base}/dashboard-customization`,{cache:'no-store'}).then(async response=>{
   const data=await response.json();if(!response.ok)throw Error(data.error??'Customization could not load.');
   if(!active)return;
   if(data.customization)await restoreCustomization(data.customization);
  }).catch(e=>{if(active){setError(e.message);setPreferencesFailed(true);}}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;state.active=false;};
  // The component is keyed by client/account. Source changes are handled separately below.
 },[base,restoreAttempt]);
 const epoch=`${c.performance!.checkedAt}:${source.periodA.startIso}:${source.periodA.endIso}`;
 const sourceMarker=useRef(epoch);
 const syncSource=useEffectEvent(()=>{const next=reconcileCustomization(applied,source);setDraft(reconcileCustomization(draft,source));void apply(next,true,false);});
 useEffect(()=>{if(sourceMarker.current!==epoch){sourceMarker.current=epoch;syncSource();}},[epoch]);
 async function apply(next=draft,force=false,save=true){
  if(!lifecycle.current.active)return;
  const sequence=++request.current;setBusy(true);setError('');setNotice('');
  try {
   validateSelection(source,next.filters);
   if(next.filters.campaignIds?.length===0||next.filters.metricKeys?.length===0)throw Error('Select at least one campaign and one metric.');
   let updated=source,asOf=c.performance!.checkedAt;
   if(next.filters.campaignIds!==null&&(force||!equal(next.filters.campaignIds,applied.filters.campaignIds))){
    const response=await fetch(`${base}/performance-explorer`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({campaignIds:next.filters.campaignIds,checkedAt:asOf})});
    const data=await response.json();if(!response.ok)throw Error(data.error??'Filtered data could not load.');
    // Campaign membership always comes from the explicit selection, even if a malformed response contains extra rows.
    const expected=new Set(next.filters.campaignIds);
    if(!data.facts?.campaigns||data.facts.campaigns.length!==expected.size||new Set(data.facts.campaigns.map((row:{id:string})=>row.id)).size!==expected.size||data.facts.campaigns.some((row:{id:string})=>!expected.has(row.id)))throw Error('The selected campaign data could not be confirmed. Refresh and try again.');
    updated=data.facts;
   }else if(next.filters.campaignIds!==null){updated=facts;asOf=checkedAt;}
   if(sequence!==request.current||!lifecycle.current.active)return;
   if(save){const response=await fetch(`${base}/dashboard-customization`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({customization:next,checkedAt:asOf})});const data=await response.json();if(!response.ok)throw Error(data.error??'Customization could not save.');}
   if(sequence!==request.current||!lifecycle.current.active)return;
   setFacts(updated);setCheckedAt(asOf);setApplied(next);setNotice(save?'Customization saved.':'');
  }catch(e){if(sequence===request.current&&lifecycle.current.active)setError(e instanceof Error?e.message:'Could not apply customization.');}
  finally{if(sequence===request.current&&lifecycle.current.active)setBusy(false);}
 }
 const allIds=available.map(campaignKey);
 const canFilter=available.every(campaign=>campaign.id&&/^\d+$/.test(campaign.id));
 return <div className="nre-meta-explorer">
  <section aria-label="Customize performance dashboard" className="nre-meta-explorer-controls nre-meta-customization nre-no-print mt-5 rounded-2xl border border-dash-border bg-dash-card p-4 sm:p-5">
   <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
    <div className="flex min-w-0 items-center gap-3"><span className="nre-meta-customization-icon flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"><CustomizationIcon kind="customize"/></span><div><h3 className="text-xl font-bold">Customize your comparison</h3><p className="mt-1 text-sm text-dash-ink-secondary">Choose the campaigns, ads and metrics you want to compare.</p></div></div>
    <Link href={`/clients/${c.id}/reports/new`} className="ml-auto inline-flex min-h-11 items-center text-right text-sm font-semibold text-dash-accent no-underline hover:no-underline">Generate a client report →</Link>
   </div>
   <div className="mt-5 grid items-start gap-3 sm:grid-cols-2">
    <details className="nre-meta-customization-card rounded-xl border border-dash-border bg-dash-card p-4"><MetaCustomizationSummary kind="campaign" title="Campaigns" status={draft.filters.campaignIds===null?'All campaigns':`${draft.filters.campaignIds.length} selected`}/>
     {!canFilter&&<p className="mt-2 text-sm">Refresh Meta data before filtering campaigns.</p>}
     <input className={`${input} mt-3`} aria-label="Search campaigns" placeholder="Search campaigns…" value={search} onChange={e=>setSearch(e.target.value)}/>
     <div className="my-3 flex flex-wrap gap-3 text-sm"><button type="button" disabled={busy||loading} className="cursor-pointer text-dash-accent underline" onClick={()=>setDraft(withCampaigns(draft,null))}>All campaigns</button><button type="button" disabled={busy||loading} className="cursor-pointer text-dash-accent underline" onClick={()=>setDraft(withCampaigns(draft,[]))}>Clear selection</button></div>
     <div className="max-h-64 space-y-3 overflow-y-auto">{available.filter(campaign=>campaign.name.toLowerCase().includes(search.trim().toLowerCase())).map(campaign=><label key={campaignKey(campaign)} className="flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-dash-accent" disabled={busy||loading||!canFilter} checked={draft.filters.campaignIds===null||draft.filters.campaignIds.includes(campaignKey(campaign))} onChange={e=>{const selected=new Set(draft.filters.campaignIds??allIds);if(e.target.checked)selected.add(campaignKey(campaign));else selected.delete(campaignKey(campaign));setDraft(withCampaigns(draft,[...selected]));}}/><span className="min-w-0 break-words">{campaign.name}{!campaign.id&&<span className="block text-xs">Refresh Meta data to enable campaign filtering.</span>}</span></label>)}</div>
    </details>
    <MetaHierarchySelection key={epoch} clientId={c.id} checkedAt={c.performance!.checkedAt} campaigns={available} value={draft} onChange={setDraft} disabled={busy||loading}/>
    <details className="nre-meta-customization-card rounded-xl border border-dash-border bg-dash-card p-4"><MetaCustomizationSummary kind="metrics" title="Metrics" status={draft.filters.metricKeys===null?'Recommended by objective':`${draft.filters.metricKeys.length} selected`}/>
     <p className="mt-2 text-sm text-dash-ink-secondary">Only metrics relevant to each campaign’s objective appear.</p><button type="button" disabled={busy||loading} className="my-3 cursor-pointer text-sm text-dash-accent underline" onClick={()=>setDraft({...draft,filters:{...draft.filters,metricKeys:null}})}>Recommended metrics</button><button type="button" disabled={busy||loading} className="ml-4 cursor-pointer text-sm text-dash-accent underline" onClick={()=>setDraft({...draft,filters:{...draft.filters,metricKeys:[]}})}>Clear metrics</button>
     <div className="max-h-64 space-y-3 overflow-y-auto">{catalog.map(metric=><label key={metric.key} className="flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-dash-accent" disabled={busy||loading} checked={draft.filters.metricKeys===null||draft.filters.metricKeys.includes(metric.key)} onChange={e=>{const selected=new Set(draft.filters.metricKeys??catalog.map(m=>m.key));if(e.target.checked)selected.add(metric.key);else selected.delete(metric.key);setDraft({...draft,filters:{...draft.filters,metricKeys:[...selected]}});}}/>{metric.label}</label>)}</div>
    </details>
   </div>
   {draft.filters.campaignIds&&draft.filters.campaignIds.length>100&&<p className="mt-3 text-sm text-dash-error">Select up to 100 campaigns, or use All campaigns.</p>}
   <div className="nre-meta-customization-footer mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-dash-border pt-4">
    <div className="min-w-0 flex-1"><p className="text-sm text-dash-ink-secondary">Campaign totals follow your campaign selection. Ad sets and ads appear separately.</p><p role="status" className={`mt-1 text-sm ${dirty?'font-medium text-dash-accent':'text-dash-ink-secondary'}`}>{dirty?'Unsaved changes':notice||'Your saved choices are remembered for this client.'}</p></div>
    <div className="flex flex-wrap items-center gap-2"><button type="button" className={secondary} disabled={busy||loading} onClick={()=>{const next=defaultCustomization();setPreferencesFailed(false);setDraft(next);void apply(next);}}>Reset customization</button><button type="button" className={primary} disabled={busy||loading||preferencesFailed||draft.filters.campaignIds?.length===0||(draft.filters.campaignIds?.length??0)>100||draft.filters.metricKeys?.length===0} onClick={()=>void apply()}>{busy?'Updating…':'Save customization'}</button></div>
   </div>
   {error&&<p role="alert" className="mt-3 text-sm text-dash-error">{error}</p>}
  </section>
  {preferencesFailed?<div className="mt-5 rounded-xl border border-dash-border bg-dash-card p-4"><p>Your saved customization could not load.</p><button type="button" className={`${secondary} mt-3`} onClick={()=>{setLoading(true);setPreferencesFailed(false);setRestoreAttempt(value=>value+1);}}>Reload customization</button></div>:loading?<p role="status" className="mt-5 text-sm">Loading your customization…</p>:dirty?<div role="status" className="mt-5 rounded-xl border border-dash-border bg-dash-card p-4">Save customization to update the dashboard with your selections.</div>:<>{children(applied.filters.campaignIds===null?facts:{...facts,campaigns:facts.campaigns.filter(row=>applied.filters.campaignIds!.includes(campaignKey(row)))},applied.filters.metricKeys,scope,checkedAt)}<MetaSelectedComparisons clientId={c.id} currency={c.currency} timezone={c.timezone} checkedAt={checkedAt} value={applied}/></>}
 </div>;
}
