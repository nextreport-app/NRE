import {describe,it,expect} from 'vitest';
import {buildMetaBudgetPlan, projectMetaBudgetSpend, type MetaBudgetEntity} from '../meta-budget-plan';
import {budgetWindow} from '../budget-monitor-facts';
const c:MetaBudgetEntity={id:'1',name:'Campaign',effective_status:'ACTIVE',daily_budget:'2000'};
const a:MetaBudgetEntity={id:'2',name:'Ad set',campaign_id:'1',effective_status:'ACTIVE',daily_budget:'1000'};
const window=(day=1)=>budgetWindow('UTC',new Date(`2026-12-${String(day).padStart(2,'0')}T12:00Z`));
const build=(campaigns=[c],adsets=[a],day=1,prior?:ReturnType<typeof buildMetaBudgetPlan>)=>buildMetaBudgetPlan({campaigns,adsets},'USD','UTC',window(day),100,prior);
describe('Meta monthly budget planning',()=>{
 it('uses CBO once, never adding child budgets',()=>expect(build().target).toBe(720));
 it('uses active ABO ad sets and skips paused parents/children',()=>{
  expect(build([{...c,daily_budget:'0'}],[a,{...a,id:'3',effective_status:'PAUSED'}]).daily).toBe(10);
  expect(build([{...c,effective_status:'PAUSED'}]).daily).toBe(0);
 });
 it('honors scheduled dates, leap months and timezone date boundaries',()=>{
  const p=build([{...c,start_time:'2026-12-10T00:00:00Z',stop_time:'2026-12-12T23:00:00Z'}]);expect(p.target).toBe(160);
  expect(budgetWindow('UTC',new Date('2028-02-01T00:00Z')).days).toBe(29);
 });
 it('does not apply current budgets retroactively and preserves observed changes',()=>{
  let first=build([c],[a],10);expect(first.target).toBe(540);for(let day=11;day<15;day++)first=build([c],[a],day,first);
  const changed=build([{...c,daily_budget:'3000'}],[a],15,first);
  expect(changed.target).toBe(710);expect(changed.allocations['2026-12-10']).toBe(20);expect(changed.stableSince).toBe('2026-12-15');expect(changed.alertReady).toBe(false);
 });
 it('requires stable consecutive observed days before automatic alerts',()=>{
  let p=build();for(let day=2;day<=4;day++)p=build([c],[a],day,p);expect(p.alertReady).toBe(true);
  expect(build([c],[a],8,p).alertReady).toBe(false);
 });
 it('does not invent a monthly allocation for lifetime budgets',()=>{
  const p=build([{...c,daily_budget:'0',lifetime_budget:'50000'}]);expect(p.target).toBeNull();expect(p.lifetime).toBe(500);expect(p.alertReady).toBe(false);
 });
 it('rejects ambiguous budgets, duplicates and orphaned ad sets',()=>{
  expect(()=>build([{...c,lifetime_budget:'100'}])).toThrow();expect(()=>build([c,c])).toThrow();expect(()=>build([], [a])).toThrow();expect(()=>build([{...c,daily_budget:'NaN'}])).toThrow();
 });
});

it('does not forecast underspend before scheduled delivery begins',()=>{
 let p=build([{...c,start_time:'2026-12-15T00:00Z'}]);for(let day=2;day<=8;day++)p=build([{...c,start_time:'2026-12-15T00:00Z'}],[a],day,p);
 expect(projectMetaBudgetSpend(p,100,100,window(8))).toBeNull();
});
it('projects measured delivery against the remaining schedule rather than full-month averages',()=>{
 let p=buildMetaBudgetPlan({campaigns:[c],adsets:[a]},'USD','UTC',window(1),0);
 for(let day=2;day<=5;day++)p=buildMetaBudgetPlan({campaigns:[c],adsets:[a]},'USD','UTC',window(day),0,p);
 expect(projectMetaBudgetSpend(p,40,45,window(5))).toBe(310);
});
it('invalidates automatic snapshots when the variance setting changes',async()=>{
 const {readBudgetSnapshot}=await import('../budget-monitor-facts');
 const config={monthlyBudget:null,currency:'USD',timezone:'UTC',metaAdAccountId:'123',budgetMonitorTolerance:5};
 const plan=build();const raw=JSON.stringify({version:2,config,month:'2026-12',checkedAt:'2026-12-01T12:00:00Z',metaBudget:plan});
 expect(readBudgetSnapshot(raw,{...config,budgetMonitorTolerance:10},new Date('2026-12-01T13:00Z'))).toBeNull();
});
it("forecasts a December 8 daily-budget increase against the approved cap immediately",async()=>{const {projectApprovedBudget}=await import("../meta-budget-plan");const {budgetFacts}=await import("../budget-monitor-facts");const w=budgetWindow("UTC",new Date("2026-12-08T12:00Z"));const p=buildMetaBudgetPlan({campaigns:[{id:"campaign",name:"Leads",effective_status:"ACTIVE",daily_budget:"12000"}],adsets:[]},"USD","UTC",w,672);expect(projectApprovedBudget(p,704,672,w)).toBe(3552);expect(budgetFacts(3000,704,672,w,30,3552)).toMatchObject({level:"projected",projectedOver:552,alertable:true});const lower=buildMetaBudgetPlan({campaigns:[{id:"campaign",name:"Leads",effective_status:"ACTIVE",daily_budget:"9600"}],adsets:[]},"USD","UTC",w,672);expect(projectApprovedBudget(lower,704,672,w)).toBe(2976);expect(budgetFacts(3000,704,672,w,30,2976).level).toBe("within")});
it("does not manufacture a daily-settings forecast from lifetime or incomplete budgets",async()=>{const {projectApprovedBudget}=await import("../meta-budget-plan");const p=build([{...c,daily_budget:"0",lifetime_budget:"50000"}]);expect(projectApprovedBudget(p,100,90,window(1))).toBeNull()});
it("can flag an overcommitted daily schedule on the first of the month",async()=>{const {projectApprovedBudget}=await import("../meta-budget-plan");const w=budgetWindow("UTC",new Date("2026-12-01T12:00Z")),p=buildMetaBudgetPlan({campaigns:[{id:"1",name:"Lead campaign",effective_status:"ACTIVE",daily_budget:"12000"}],adsets:[]},"USD","UTC",w,0);expect(projectApprovedBudget(p,50,null,w)).toBe(3720)});
