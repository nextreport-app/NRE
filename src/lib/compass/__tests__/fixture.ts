import type { CompassContext } from "../model";
export function context(): CompassContext { return {
 client:{id:"client",name:"Example business",currency:"USD",timezone:"UTC"},days:7,checkedAt:"2026-12-21T12:00:00Z",decisions:[],sources:[
  {id:"meta",name:"Meta Ads",href:"/performance/meta-ads?client=client",status:"ready",timezone:"UTC",checkedAt:"2026-12-21T12:00:00Z",current:{startIso:"2026-12-14",endIso:"2026-12-20"},previous:{startIso:"2026-12-07",endIso:"2026-12-13"},note:"Saved source",metrics:[{label:"Ad spend",current:200,previous:100,unit:"money"},{label:"Website leads",current:30,previous:60,outcome:true}]},
  {id:"ga4",name:"GA4",href:"/performance/google-analytics?client=client",status:"ready",timezone:"UTC",checkedAt:"2026-12-21T12:00:00Z",current:{startIso:"2026-12-14",endIso:"2026-12-20"},previous:{startIso:"2026-12-07",endIso:"2026-12-13"},note:"Saved source",metrics:[{label:"Website sessions",current:400,previous:200}]},
  {id:"search",name:"Search Console",href:"/performance/search-console?client=client",status:"missing",timezone:"America/Los_Angeles",checkedAt:null,current:null,previous:null,note:"Connect site",metrics:[]},
 ]};}
