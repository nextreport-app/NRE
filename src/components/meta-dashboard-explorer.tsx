"use client";
import { useRouter } from "next/navigation";
import { normalizeMetaAccountId } from "@/lib/meta-client-account";
import { dashboardReportType, storeSetup, viewKey } from "./report-upload-wizard/saved-setup";
import {usePerformanceCache} from './performance-cache-provider';
import {useEffect,useEffectEvent,useRef,useState,type ReactNode} from 'react';
import type {OverviewRow} from '@/lib/agency-overview';
import type {PerformanceFacts} from '@/lib/performance-monitor/facts';
import {campaignKey,metricCatalog,validateSelection} from '@/lib/performance-monitor/explorer';
import {defaultCustomization,reconcileCustomization,type DashboardCustomization} from '@/lib/performance-monitor/customization';
import {MetaHierarchySelection} from './meta-hierarchy-selection';
import {MetaSelectedComparisons} from './meta-selected-comparisons';
import {CustomizationIcon,MetaCustomizationSummary} from './meta-customization-summary';
const secondary='cursor-pointer inline-flex min-h-11 items-center justify-center rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm font-semibold text-dash-accent hover:border-dash-accent disabled:opacity-50 disabled:cursor-not-allowed';
const primary='cursor-pointer inline-flex min-h-11 items-center justify-center rounded-lg bg-dash-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed';
const equal=(a:unknown,b:unknown)=>JSON.stringify(a,(_,value)=>Array.isArray(value)?[...value].sort():value)===JSON.stringify(b,(_,value)=>Array.isArray(value)?[...value].sort():value);
export type MetaDateControls = ReactNode | ((controls:{beforeSave:()=>Promise<boolean>;busy:boolean;disabled:boolean;dirty:boolean;resetControl:ReactNode})=>ReactNode);
export function MetaDashboardExplorer({client:c,children,dateControls}:{client:OverviewRow;dateControls?:MetaDateControls;children:(facts:PerformanceFacts,metricKeys:string[]|null,scope:string,sourceCheckedAt:string|undefined,details:(campaignId:string)=>ReactNode)=>ReactNode}){
 const router = useRouter();
 const sessionCache=usePerformanceCache();
 const source=c.performance!.facts!,request=useRef(0),lifecycle=useRef({active:true}),pendingSelection=useRef<DashboardCustomization|null>(null);
 const [draft,setDraft]=useState<DashboardCustomization>(defaultCustomization),[applied,setApplied]=useState<DashboardCustomization>(defaultCustomization),[facts,setFacts]=useState(source),[checkedAt,setCheckedAt]=useState(c.performance!.checkedAt),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(true),[preferencesFailed,setPreferencesFailed]=useState(false),[restoreAttempt,setRestoreAttempt]=useState(0),[revision,setRevision]=useState(0);
 const catalog=metricCatalog(source),available=source.campaigns.filter(campaign=>campaign.current.spend>0),dirty=!equal(draft,applied),scope=applied.filters.campaignIds===null?'Account totals':'Selected campaigns totals';
 function startReport() {
   const account = normalizeMetaAccountId(c.performance?.config.metaAdAccountId);
   const selected = applied.filters.campaignIds;
   const rows = source.campaigns.filter(row => selected ? selected.includes(campaignKey(row)) : row.current.spend > 0);
   if (!account || !rows.length || rows.some(row => !row.id) || (selected && rows.length !== selected.length)) {
     setError("Update the dashboard to confirm the account and campaign IDs before creating a report.");
     return;
   }
   try {
     const id = crypto.randomUUID();
     storeSetup(sessionStorage, viewKey(c.id, id), {
       version:1, clientId:c.id, savedAt:Date.now(), source:"api", account, currency:c.currency, timezone:c.timezone,
       period:{startIso:facts.periodA.startIso,endIso:facts.periodA.endIso},compare:null,
       reportType:dashboardReportType(facts.periodA,c.timezone), anchorToSelection:true, months:1,layout:null, showBudget:false,previous:false,
       campaigns:rows.map(row=>({id:row.id!,name:row.name,objective:row.objective})),
       dashboard:{metrics:applied.filters.metricKeys,hasDrilldowns:!!(applied.adsets.length||applied.ads.length)},
       options:{selectedAdSets:[],csvAlignResults:false},
     });
     router.push(`/clients/${encodeURIComponent(c.id)}/reports/new?view=${id}`);
   } catch {
     setError("Could not carry this view to the wizard. Check browser storage or start a blank report.");
   }
 }
 const base=`/api/clients/${encodeURIComponent(c.id)}`;
 const restoreCustomization=useEffectEvent(async(value:DashboardCustomization)=>{const next=reconcileCustomization(value,source);setDraft(next);await apply(next,false,false);});
 useEffect(()=>{
  let active=true;const state=lifecycle.current;state.active=true;
  sessionCache.read<{customization:DashboardCustomization|null}>(`${base}/dashboard-customization`,restoreAttempt>0).then(async data=>{
   if(!active)return;
   if(data.customization)await restoreCustomization(data.customization);
  }).catch(e=>{if(active){setError(e.message);setPreferencesFailed(true);}}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;state.active=false;};
  // The component is keyed by client/account. Source changes are handled separately below.
 },[base,restoreAttempt,sessionCache]);
 const epoch=`${c.performance!.checkedAt}:${source.periodA.startIso}:${source.periodA.endIso}`;
 const sourceMarker=useRef(epoch);
 const syncSource=useEffectEvent(()=>{const next=reconcileCustomization(pendingSelection.current??applied,source);setDraft(reconcileCustomization(draft,source));void apply(next,true,false);});
 useEffect(()=>{if(sourceMarker.current!==epoch){sourceMarker.current=epoch;syncSource();}},[epoch]);
 async function apply(next=draft,force=false,save=true,stageOnly=false){
  if(!lifecycle.current.active)return false;
  const sequence=++request.current;setBusy(true);setError('');setNotice('');
  try {
   validateSelection(source,next.filters);
   if(next.filters.campaignIds?.length===0||next.filters.metricKeys?.length===0)throw Error('Select at least one campaign and one metric.');
   let updated=source,asOf=c.performance!.checkedAt;
   if(!stageOnly&&next.filters.campaignIds!==null&&(force||!equal(next.filters.campaignIds,applied.filters.campaignIds))){
    const response=await fetch(`${base}/performance-explorer`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({campaignIds:next.filters.campaignIds,checkedAt:asOf})});
    const data=await response.json();if(!response.ok)throw Error(data.error??'Filtered data could not load.');
    // Campaign membership always comes from the explicit selection, even if a malformed response contains extra rows.
    const expected=new Set(next.filters.campaignIds);
    if(!data.facts?.campaigns||data.facts.campaigns.length!==expected.size||new Set(data.facts.campaigns.map((row:{id:string})=>row.id)).size!==expected.size||data.facts.campaigns.some((row:{id:string})=>!expected.has(row.id)))throw Error('The selected campaign data could not be confirmed. Click Update and try again.');
    updated=data.facts;
   }else if(!stageOnly&&next.filters.campaignIds!==null){updated=facts;asOf=checkedAt;}
   if(sequence!==request.current||!lifecycle.current.active)return false;
   if(save){const response=await fetch(`${base}/dashboard-customization`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({customization:next,checkedAt:asOf})});const data=await response.json();if(!response.ok)throw Error(data.error??'Customization could not save.');await sessionCache.read(`${base}/dashboard-customization`,true);}
   if(sequence!==request.current||!lifecycle.current.active)return false;
   if(stageOnly){pendingSelection.current=next;return true;}
   pendingSelection.current=null;
   setFacts(updated);setCheckedAt(asOf);setApplied(next);setRevision(value=>value+1);setNotice(save?'Performance updated. Selections remembered.':'');return true;
  }catch(e){if(sequence===request.current&&lifecycle.current.active)setError(e instanceof Error?e.message:'Could not apply customization.');return false;}
  finally{if(sequence===request.current&&lifecycle.current.active)setBusy(false);}
 }
 return <div className="nre-meta-explorer">
  <section aria-label="Customize performance dashboard" className="nre-meta-explorer-controls nre-meta-customization nre-no-print mt-5 rounded-2xl border border-dash-border bg-dash-card p-3 sm:p-4">
   <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
    <div className="flex min-w-0 items-center gap-3"><span className="nre-meta-customization-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"><CustomizationIcon kind="customize"/></span><div><h3 className="text-xl font-bold">Select campaigns to compare</h3><p className="mt-1 text-sm text-dash-ink-secondary">Select campaigns, ad sets, ads and metrics.</p></div></div>
   </div>
   <div className="mt-3 space-y-3">
    <MetaHierarchySelection key={epoch} clientId={c.id} checkedAt={c.performance!.checkedAt} campaigns={available} footerAction={typeof dateControls==='function'?<button type="button" className="ml-auto inline-flex min-h-11 cursor-pointer items-center border-0 bg-transparent px-0 py-2 text-sm font-semibold text-dash-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dash-accent disabled:cursor-not-allowed disabled:opacity-50" disabled={busy||loading} onClick={()=>setDraft(defaultCustomization())}>Reset selections</button>:undefined} value={draft} onChange={setDraft} disabled={busy||loading}/>
    <details className="nre-meta-customization-card rounded-xl border border-dash-border bg-dash-card p-3"><MetaCustomizationSummary kind="metrics" title="Metric selection" status={draft.filters.metricKeys===null?'Recommended by objective':`${draft.filters.metricKeys.length} selected`}/>
     <p className="mt-2 text-sm text-dash-ink-secondary">Only metrics relevant to each campaign’s objective appear.</p><button type="button" disabled={busy||loading} className="my-3 cursor-pointer text-sm text-dash-accent underline" onClick={()=>setDraft({...draft,filters:{...draft.filters,metricKeys:null}})}>Recommended metrics</button><button type="button" disabled={busy||loading} className="ml-4 cursor-pointer text-sm text-dash-accent underline" onClick={()=>setDraft({...draft,filters:{...draft.filters,metricKeys:[]}})}>Clear metrics</button>
     <div className="grid max-h-80 gap-3 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">{catalog.map(metric=><label key={metric.key} className="flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-dash-accent" disabled={busy||loading} checked={draft.filters.metricKeys===null||draft.filters.metricKeys.includes(metric.key)} onChange={e=>{const selected=new Set(draft.filters.metricKeys??catalog.map(m=>m.key));if(e.target.checked)selected.add(metric.key);else selected.delete(metric.key);setDraft({...draft,filters:{...draft.filters,metricKeys:[...selected]}});}}/>{metric.label}</label>)}</div>
    </details>
   </div>
   {draft.filters.campaignIds&&draft.filters.campaignIds.length>100&&<p className="mt-3 text-sm text-dash-error">Select up to 100 campaigns, or use All campaigns.</p>}

   {typeof dateControls==='function'?dateControls({dirty,beforeSave:()=>apply(draft,false,true,true),busy:busy||loading,disabled:preferencesFailed||draft.filters.campaignIds?.length===0||(draft.filters.campaignIds?.length??0)>100||draft.filters.metricKeys?.length===0,resetControl:null}):<>
   <div className="nre-meta-customization-footer mt-3 flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:flex-wrap sm:items-center border-t border-dash-border pt-3">
    <div className="min-w-0 flex-1 sm:min-w-48"><p className="text-sm text-dash-ink-secondary">Selections are remembered when you show performance.</p><p role="status" className={`mt-1 text-sm ${dirty?'font-medium text-dash-accent':'text-dash-ink-secondary'}`}>{dirty?'Changes not applied':notice||'Campaign totals and selected ad sets/ads appear separately.'}</p></div>
    <div className="flex flex-wrap items-center gap-2"><button type="button" className={secondary} disabled={busy||loading} onClick={()=>{const next=defaultCustomization();setPreferencesFailed(false);setDraft(next);void apply(next);}}>Reset selections</button><button type="button" className={primary} disabled={busy||loading||preferencesFailed||draft.filters.campaignIds?.length===0||(draft.filters.campaignIds?.length??0)>100||draft.filters.metricKeys?.length===0} onClick={()=>void apply()}>{busy?'Updating…':'Update'}</button></div>
   </div>
   </>}
   {error&&<p role="alert" className="mt-3 text-sm text-dash-error">{error}</p>}
  </section>
  {typeof dateControls!=='function'&&dateControls}
  {!loading && !preferencesFailed && c.linked && available.length > 0 && (
    <div className="my-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dash-border bg-dash-card p-4">
      <div className="min-w-0 flex-1 basis-60 text-sm text-dash-ink-secondary">
        <strong className="block text-dash-ink">Applied view · {applied.filters.campaignIds?.length ?? available.length} {(applied.filters.campaignIds?.length ?? available.length) === 1 ? "campaign" : "campaigns"}</strong>
        {facts.periodA.startIso} – {facts.periodA.endIso} · {c.timezone}
        {dirty && <p>Apply your selections before creating the report.</p>}
      </div>
      <button type="button" className={primary} disabled={busy || dirty} onClick={startReport}>Create report from this view →</button>
    </div>
  )}
  {preferencesFailed?<div className="mt-5 rounded-xl border border-dash-border bg-dash-card p-4"><p>Your saved customization could not load.</p><button type="button" className={`${secondary} mt-3`} onClick={()=>{setLoading(true);setPreferencesFailed(false);setRestoreAttempt(value=>value+1);}}>Reload customization</button></div>:loading?<p role="status" className="mt-5 text-sm">Loading saved selections…</p>:<div key={revision}>{children(applied.filters.campaignIds===null?facts:{...facts,campaigns:facts.campaigns.filter(row=>applied.filters.campaignIds!.includes(campaignKey(row)))},applied.filters.metricKeys,scope,checkedAt,(campaignId)=><MetaSelectedComparisons clientId={c.id} currency={c.currency} timezone={c.timezone} checkedAt={checkedAt} value={applied} campaignId={campaignId}/>)}</div>}
 </div>;
}
