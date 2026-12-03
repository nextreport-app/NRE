"use client";
import {useEffect,useRef,useState} from 'react';
import type {CampaignPerformance} from '@/lib/performance-monitor/facts';
import type {DrilldownResponse} from '@/lib/performance-monitor/drilldown';
import type {DashboardCustomization} from '@/lib/performance-monitor/customization';
import {MetaCustomizationSummary} from './meta-customization-summary';
const button='min-h-11 cursor-pointer rounded-lg border border-dash-border px-3 py-2 text-sm font-semibold text-dash-accent disabled:cursor-not-allowed disabled:opacity-50';
const input='mt-1 w-full rounded-lg border border-dash-border bg-dash-card px-3 py-2 text-sm';
type Parent={id:string;name:string;campaignId:string};
export function MetaHierarchySelection({clientId,checkedAt,campaigns,value,onChange,disabled}:{clientId:string;checkedAt:string;campaigns:CampaignPerformance[];value:DashboardCustomization;onChange:(next:DashboardCustomization)=>void;disabled:boolean}) {
  const selected=campaigns.filter(c=>c.id&&(value.filters.campaignIds===null||value.filters.campaignIds.includes(c.id)));
  return <>
    <EntityPicker key={`adsets:${selected.map(c=>c.id).join(',')}`} level="adset" clientId={clientId} checkedAt={checkedAt} parents={selected.map(c=>({id:c.id!,campaignId:c.id!,name:c.name}))} value={value} onChange={onChange} disabled={disabled}/>
    <EntityPicker key={`ads:${value.adsets.map(c=>c.id).join(',')}`} level="ad" clientId={clientId} checkedAt={checkedAt} parents={value.adsets} value={value} onChange={onChange} disabled={disabled}/>
  </>;
}
function EntityPicker({level,clientId,checkedAt,parents,value,onChange,disabled}:{level:'adset'|'ad';clientId:string;checkedAt:string;parents:Parent[];value:DashboardCustomization;onChange:(next:DashboardCustomization)=>void;disabled:boolean}) {
  const [parentId,setParentId]=useState(''),[data,setData]=useState<DrilldownResponse|null>(null),[search,setSearch]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const appliedSearch=useRef('');
  const state=useRef({active:true,sequence:0,controller:null as AbortController|null}),cache=useRef(new Map<string,DrilldownResponse>());
  useEffect(()=>{const current=state.current;current.active=true;return()=>{current.active=false;current.sequence++;current.controller?.abort();};},[]);
  const label=level==='ad'?'Ads':'Ad sets',rows=level==='ad'?value.ads:value.adsets;
  async function load(id:string,page=0,term='') {
    const current=state.current,sequence=++current.sequence;current.controller?.abort();const controller=new AbortController();current.controller=controller;
    appliedSearch.current=term;setParentId(id);setError('');setData(null);if(!id){setBusy(false);return;}
    const parent=parents.find(p=>p.id===id);if(!parent)return;
    setBusy(true);
    try {
      const query={level,campaignId:parent.campaignId,...(level==='ad'?{adsetId:id}:{}),checkedAt,page,search:term,catalogOnly:true};
      const key=JSON.stringify(query);let result=cache.current.get(key);
      if(!result){const response=await fetch(`/api/clients/${encodeURIComponent(clientId)}/performance-drilldown`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(query),signal:controller.signal});const body=await response.json();if(!response.ok)throw Error(body.error??`${label} could not load.`);if(body.sourceCheckedAt!==checkedAt||body.campaignId!==parent.campaignId||body.level!==level||(level==='ad'&&body.adsetId!==id)||!Array.isArray(body.entities))throw Error('The comparison changed. Refresh and try again.');result=body as DrilldownResponse;cache.current.set(key,result);}
      if(current.active&&current.sequence===sequence)setData(result);
    }catch(e){if(current.active&&current.sequence===sequence)setError(e instanceof Error?e.message:`${label} could not load.`);}finally{if(current.active&&current.sequence===sequence)setBusy(false);}
  }
  function select(entity:DrilldownResponse['entities'][number],checked:boolean) {
    const parent=parents.find(p=>p.id===parentId);if(!parent)return;
    if(level==='adset'){
      onChange({...value,adsets:checked?[...value.adsets,{id:entity.id,name:entity.name,campaignId:parent.campaignId}]:value.adsets.filter(row=>row.id!==entity.id),ads:checked?value.ads:value.ads.filter(row=>row.adsetId!==entity.id)});
    }else onChange({...value,ads:checked?[...value.ads,{id:entity.id,name:entity.name,campaignId:parent.campaignId,adsetId:parent.id,adsetName:parent.name}]:value.ads.filter(row=>row.id!==entity.id)});
  }
  return <details className="nre-meta-customization-card rounded-xl border border-dash-border bg-dash-card p-4"><MetaCustomizationSummary kind={level} title={label} status={rows.length?`${rows.length} selected`:'Optional · None selected'}/>
    <p className="mt-2 text-sm text-dash-ink-secondary">{level==='adset'?'Choose a campaign to add ad-set comparisons.':'Choose a selected ad set to add individual ads.'}</p>
    {parents.length>0?<>
      <label className="mt-3 block text-sm">{level==='adset'?'Campaign for ad sets':'Ad set for ads'}<select className={input} aria-label={level==='adset'?'Campaign for ad sets':'Ad set for ads'} disabled={disabled||busy} value={parentId} onChange={e=>{setSearch('');void load(e.target.value);}}><option value="">Choose {level==='adset'?'campaign':'ad set'}…</option>{parents.map(parent=><option key={parent.id} value={parent.id}>{parent.name}</option>)}</select></label>
      {parentId&&<form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();void load(parentId,0,search.trim());}}><label className="min-w-0 flex-1 text-sm">Search {label.toLowerCase()}<input className={input} maxLength={100} value={search} disabled={disabled||busy} onChange={e=>setSearch(e.target.value)}/></label><button type="submit" className={button} disabled={disabled||busy}>Search</button></form>}
    </>:<p className="mt-3 text-sm">{level==='adset'?'Select a campaign first.':'Select an ad set above first.'}</p>}
    {busy&&<p role="status" className="mt-3 text-sm">Loading {label.toLowerCase()}…</p>}
    {error&&<p role="alert" className="mt-3 text-sm text-dash-error">{error} <button type="button" className="cursor-pointer underline" disabled={disabled||busy} onClick={()=>void load(parentId,0,search.trim())}>Retry</button></p>}
    {data&&<><div className="mt-3 max-h-64 space-y-3 overflow-y-auto">{data.entities.map(entity=><label key={entity.id} className="flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-dash-accent" checked={rows.some(row=>row.id===entity.id)} disabled={disabled||busy||(rows.length>=50&&!rows.some(row=>row.id===entity.id))} onChange={e=>select(entity,e.target.checked)}/><span className="min-w-0 break-words">{entity.name}</span></label>)}{!data.entities.length&&<p className="text-sm">No spending {label.toLowerCase()} match this search.</p>}</div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm"><span>Page {data.page+1} of {data.pages}</span><div className="flex gap-2"><button type="button" className={button} disabled={disabled||busy||data.page===0} onClick={()=>void load(parentId,data.page-1,appliedSearch.current)}>Previous</button><button type="button" className={button} disabled={disabled||busy||data.page+1>=data.pages} onClick={()=>void load(parentId,data.page+1,appliedSearch.current)}>Next</button></div></div>
    </>}
    {rows.length>0&&<div className="mt-3 border-t border-dash-border pt-3"><p className="text-sm font-medium">Selected {label.toLowerCase()} ({rows.length}/50)</p><ul className="mt-2 space-y-2">{rows.map(row=><li key={row.id} className="flex items-start justify-between gap-2 text-sm"><span className="min-w-0 break-words">{row.name}</span><button type="button" className="min-h-8 shrink-0 cursor-pointer text-dash-accent underline" disabled={disabled} aria-label={`Remove ${row.name}`} onClick={()=>{if(level==='adset')onChange({...value,adsets:value.adsets.filter(item=>item.id!==row.id),ads:value.ads.filter(item=>item.adsetId!==row.id)});else onChange({...value,ads:value.ads.filter(item=>item.id!==row.id)});}}>Remove</button></li>)}</ul></div>}
  </details>;
}
