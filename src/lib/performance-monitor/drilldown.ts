import type {MetaInsightRow,MetaAdSetReportingConfig} from '../meta-api';
import type {CampaignPerformance,PeriodMetrics} from './facts';
import {supplementalMetrics} from './supplemental-metrics';
import {configuredCustomEventName,configuredResultAction} from '../nre/meta-api-sync/configured-result-event';
import {directlyEvidencedResult} from '../nre/meta-api-sync/direct-result-evidence';
import {resolveObjectiveFromResultType} from '../nre/result-type-map';
export type DrilldownLevel='adset'|'ad';
export interface DrilldownEntity {id:string;name:string;previousName?:string;adsetId:string;adsetName:string;comparison:CampaignPerformance;selectedResult:string;previousResult:string;selectedResultCount:number|null;previousResultCount:number|null;resultBasis:string;note:string|null;status:string|null;thumbnailUrl:string|null;}
export interface DrilldownResponse {level:DrilldownLevel;campaignId:string;campaignName:string;adsetId:string|null;adsetName:string|null;checkedAt:string;sourceCheckedAt:string;periodA:{startIso:string;endIso:string};periodB:{startIso:string;endIso:string};entities:DrilldownEntity[];total:number;page:number;pages:number;pageSize:number;warnings:string[];}
const numeric=(raw:unknown)=>(typeof raw==='string'||typeof raw==='number')&&raw!=null&&String(raw).trim()!==''&&Number.isFinite(Number(raw))&&Number(raw)>=0?Number(raw):null;
export function scopedEntityRows(rows:MetaInsightRow[],scope:{level:DrilldownLevel;campaignId:string;adsetId?:string},period:{startIso:string;endIso:string}) {
 const result=new Map<string,MetaInsightRow>();
 for(const row of rows){const id=scope.level==='ad'?row.ad_id:row.adset_id;if(typeof id!=='string'||!/^\d+$/.test(id)||typeof row.adset_id!=='string'||!/^\d+$/.test(row.adset_id)||row.campaign_id!==scope.campaignId||(scope.adsetId&&row.adset_id!==scope.adsetId)||row.date_start!==period.startIso||row.date_stop!==period.endIso||numeric(row.spend)===null||numeric(row.impressions)===null||result.has(id))throw Error('Meta returned incomplete, duplicate or out-of-scope drill-down rows. Retry the comparison.');result.set(id,row);}
 return result;
}
function primary(row:MetaInsightRow|undefined,config:MetaAdSetReportingConfig|undefined){
 const unavailable={action:null as string|null,count:null as number|null,label:'Unavailable',objective:'RESULTS',cost:'Cost per result',basis:'Unavailable'};
 if(!row)return unavailable;
 try{
  const goal=row.optimization_goal??config?.optimization_goal;
  const matchingConfig=!row.optimization_goal||!config?.optimization_goal||row.optimization_goal===config.optimization_goal?config:undefined;
  const goalChannels:Record<string,{label:string;types?:string[];field?:"video_thruplay_watched_actions"|"video_continuous_2_sec_watched_actions"}>={
   POST_ENGAGEMENT:{label:"Post engagements",types:["post_engagement"]},PAGE_LIKES:{label:"Page likes",types:["like","page_like"]},CONVERSATIONS:{label:"Messaging conversations started",types:["onsite_conversion.messaging_conversation_started_7d"]},VIDEO_VIEWS:{label:"Video views",types:["video_view"]},THRUPLAY:{label:"ThruPlay",field:"video_thruplay_watched_actions"},TWO_SECOND_CONTINUOUS_VIDEO_VIEWS:{label:"2-second continuous video plays",field:"video_continuous_2_sec_watched_actions"}
  };
  const channel=goal?goalChannels[goal]:undefined;
  if(channel){const type=channel.field??channel.types!.find(type=>row.actions?.some(value=>value.action_type===type));const entries=channel.field?row[channel.field]:row.actions?.filter(value=>value.action_type===type);if(!type||entries?.length!==1||numeric(entries[0].value)===null)return unavailable;const mapped=resolveObjectiveFromResultType(channel.label);return {action:type,count:Number(entries[0].value),label:mapped?.resultLabel??channel.label,objective:mapped?.resultLabel??channel.label,cost:mapped?.costLabel??'Cost per result',basis:'Reported optimization goal'};}
  const action=matchingConfig?configuredResultAction(matchingConfig):undefined;
  const custom=matchingConfig?configuredCustomEventName(matchingConfig):undefined;
  const observed=(type:string)=>{const values=[...(row.actions??[]),...(row.conversions??[])].filter(value=>value.action_type===type);return values.length>0&&values.every(value=>numeric(value.value)!==null);};
  const has=action?observed(action)||(custom&&observed(custom))||(action==='offsite_conversion.fb_pixel_schedule'&&observed('schedule_website'))||(action==='offsite_conversion.fb_pixel_submit_application'&&observed('submit_application_website')):goal==='LINK_CLICKS'?numeric(row.inline_link_clicks)!==null||observed('link_click'):goal==='REACH'?numeric(row.reach)!==null:goal==='IMPRESSIONS'?numeric(row.impressions)!==null:goal==='LANDING_PAGE_VIEWS'?observed('landing_page_view'):goal==='LEAD_GENERATION'?['onsite_conversion.lead_grouped','onsite_conversion.lead','leadgen_grouped'].some(observed):false;
  if(!has)return {...unavailable,basis:'No observed count for the ad-set goal'};
  const value=directlyEvidencedResult({...row,optimization_goal:goal,configured_result_action:action,...(custom?{configured_custom_event_name:custom,configured_result_type:custom}:{})});
  if(!value||numeric(value.value)===null)return unavailable;
  const mapped=custom||value.action_type.startsWith('offsite_conversion.custom.')?null:resolveObjectiveFromResultType(value.csvResultType);
  const label=mapped?.resultLabel??(custom?`Custom · ${custom}`:'Configured conversion');
  return {action:value.action_type,count:Number(value.value),label,objective:label,cost:mapped?.costLabel??`Cost per ${label.toLowerCase()}`,basis:'Current ad-set goal'};
 }catch{return {...unavailable,basis:'Result evidence could not be confirmed'};}
}
function periodMetrics(row:MetaInsightRow|undefined,goal:ReturnType<typeof primary>):PeriodMetrics{
 if(!row)return {spend:0,impressions:0,clicks:null,ctr:null,cpc:null,results:null,cpr:null,reach:null,linkClicks:null,linkCpc:null};
 const spend=Number(row.spend),impressions=Number(row.impressions),clicks=numeric(row.clicks),results=goal.count;
 const extra=supplementalMetrics(row);
 const purchase=goal.action&&/^(?:offsite_conversion\.fb_pixel_purchase|omni_purchase|purchase|onsite_conversion\.purchase)$/.test(goal.action);
 const values=purchase?row.action_values?.filter(value=>value.action_type===goal.action):undefined;
 const purchaseValue=values?.length===1?numeric(values[0].value):null;
 return {spend,impressions,clicks,ctr:clicks!=null&&impressions>0?clicks/impressions*100:null,cpc:clicks!=null&&clicks>0?spend/clicks:null,...extra,results,cpr:results!=null&&results>0?spend/results*(goal.objective==='REACH'?1000:1):null,purchaseValue,roas:purchaseValue!=null&&spend>0?purchaseValue/spend:null,roasSpend:purchase?spend:null};
}
export function buildDrilldownEntity(id:string,level:DrilldownLevel,a:MetaInsightRow|undefined,b:MetaInsightRow|undefined,config:MetaAdSetReportingConfig|undefined):DrilldownEntity{
 const currentGoal=primary(a,config),previousGoal=primary(b,config),goal=currentGoal.action?currentGoal:previousGoal.action?previousGoal:currentGoal;
 const current=periodMetrics(a,currentGoal),previous=periodMetrics(b,previousGoal);
 const comparable=!!currentGoal.action&&currentGoal.action===previousGoal.action&&currentGoal.count!=null&&previousGoal.count!=null;
 const changed=!!currentGoal.action&&!!previousGoal.action&&currentGoal.action!==previousGoal.action;
 if(changed){previous.results=null;previous.cpr=null;previous.roas=null;previous.purchaseValue=null;}
 const name=(level==='ad'?a?.ad_name??b?.ad_name:a?.adset_name??b?.adset_name)??`${level==='ad'?'Ad':'Ad set'} ${id}`;
 const previousName=level==='ad'?b?.ad_name:b?.adset_name;
 return {id,name,...(previousName&&previousName!==name?{previousName}:{}),adsetId:(a??b)!.adset_id!,adsetName:a?.adset_name??b?.adset_name??'Ad set',comparison:{id,name,objective:goal.objective,costLabel:goal.cost,current,previous,comparableResults:comparable,signals:[]},selectedResult:currentGoal.label,previousResult:previousGoal.label,selectedResultCount:currentGoal.count,previousResultCount:previousGoal.count,resultBasis:'Results follow the current ad-set goal in each period; historical goal settings are not confirmed.',note:changed?'Result definitions differ between periods. Primary result and cost changes are not rated.':!currentGoal.action||!previousGoal.action?'Some primary result evidence is unavailable. Missing counts are not estimated.':null,status:null,thumbnailUrl:null};
}
