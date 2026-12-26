import { describe, it, expect } from "vitest";
import {matchCampaigns, viewMetrics, readSetup, storeSetup, setupMismatch, setupKey, type WizardSetup} from "../saved-setup";

const makeStore = () => {
  const values = new Map<string,string>();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    key: (i:number) => [...values.keys()][i] ?? null,
    getItem: (key:string)=>values.get(key) ?? null,
    setItem: (key:string,value:string)=>{values.set(key,value);},
    removeItem: (key:string)=>values.delete(key),
  } satisfies Storage;
};
const view:WizardSetup = {
  version:1,clientId:"c",account:"123",timezone:"Asia/Kolkata",currency:"INR",savedAt:100,source:"api",
  reportType:"WEEKLY",period:{startIso:"2026-07-01",endIso:"2026-07-07"},layout:null,months:1,compare:null,
  campaigns:[{id:"111",name:"A"},{id:"333",name:"B"}],
  dashboard:{metrics:["spend","cpr"],hasDrilldowns:false},
  options:{selectedAdSets:[],csvAlignResults:false},previous:false,showBudget:false,
};
describe("explicit wizard choices",()=>{
  it("remembers options without allowing source rows or upload sessions",()=>{
    const store = makeStore();
    const key = setupKey("u","c");
    const csv:WizardSetup={...view,source:"csv",account:null,dashboard:undefined,
      options:{...view.options,campaignMetricOverrides:{a:["reach","link_clicks"]},reportDesign:{kind:"builtin",variant:"LIGHT"}}};
    storeSetup(store,key,csv);
    expect(readSetup(store,setupKey("other","c"),"c",false,101)).toBeNull();
    expect(readSetup(store,key,"c",false,101)).toMatchObject({period:view.period,options:csv.options});
    for(const extra of [{file:"csv"},{uploadSessionId:"old"},{rows:[]},{options:{...csv.options,selectedMetrics:[{value:2}]}}])
      expect(()=>storeSetup(store,key,{...csv,...extra} as WizardSetup)).toThrow();
    expect(readSetup(store,key,"c",false,8*86400000)).toBeNull();
    expect(store.getItem(key)).toBeNull();
  });
  it("ignores a stale or unrelated dashboard handoff",()=>{
    const store=makeStore();
    storeSetup(store,"a",view);
    expect(readSetup(store,"a","c",true,120)).toEqual(view);
    expect(readSetup(store,"a","other",true,120)).toBeNull();
    storeSetup(store,"a",view);
    expect(readSetup(store,"a","c",true,31*60000)).toBeNull();
    store.setItem("a","not valid");
    expect(readSetup(store,"a","c",true)).toBeNull();
  });
  it("rejects a changed source or account even with matching campaign names",()=>{
    const context={account:"act_123",currency:"INR",timezone:"Asia/Kolkata",source:"api"};
    expect(setupMismatch(view,context)).toBe("");
    for(const change of [{account:"234"},{currency:"USD"},{source:"csv"},{timezone:"UTC"}])
      expect(setupMismatch(view,{...context,...change})).toBeTruthy();
  });
  it("matches exactly two IDs out of five, preserving renames",()=>{
    const result=matchCampaigns(view,["AA","B","C","D","E"],{"111":"AA","222":"C","333":"B","444":"D","555":"E"});
    expect([...result.matches.keys()]).toEqual(["AA","B"]);
    expect(result.renamed).toEqual(["AA"]);
  });
  it("never falls back to a different ID or a newly added campaign",()=>{
    const r=matchCampaigns(view,["A","B","C"],{"222":"A","333":"B","444":"C"});
    expect([...r.matches.keys()]).toEqual(["B"]);
    expect(r.missing).toEqual(["A"]);
    expect(matchCampaigns(view,["A"],{"111":"A","999":"A"}).matches.size).toBe(0);
    expect(matchCampaigns(view,["A","B"],{}).matches.size).toBe(0);
  });
  it("uses fresh metric definitions, flags unavailable choices and respects minimums",()=>{
    const cards=["spend","reach","impressions","ctr","cpc_link_click","link_clicks"].map(key=>({key,csvName:key}));
    const r=viewMetrics(["cpc_link","cpr","spend"],cards.slice(0,4),cards.slice(4),"other");
    expect(r.selected.map(m=>m.key)).toEqual(["cpc_link_click","spend","reach","impressions"]);
    expect(r.skipped).toEqual(["cpr"]);
    expect(r.added).toBe(2);
    const cost={key:"cost_per_lead",csvName:"cost per result"};
    expect(viewMetrics(["cpr"],cards,[cost],"other").selected[0]).toEqual(cost);
  });
});
