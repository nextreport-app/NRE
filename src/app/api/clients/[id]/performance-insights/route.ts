import {NextResponse} from 'next/server';
import {z} from 'zod';
import {auth} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {apiErrorResponse} from '@/lib/api-error';
import {ServiceError} from '@/lib/service-error';
import {readPerformanceSnapshot} from '@/lib/performance-monitor/facts';
import {resolveClientUser,updateResolvedProviderUser} from '@/lib/client-provider-connections';
import {decryptMetaToken,encryptMetaToken} from '@/lib/meta-token-storage';
import {ensureFreshMetaAccessToken,fetchMetaAnalysisInsights,fetchMetaAdSetReportingConfigs,fetchMetaCreativeDetails,type MetaInsightRow,type MetaAdSetReportingConfig} from '@/lib/meta-api';
import {enforceRateLimit} from '@/lib/usage-rate-limit';
import {getSubscriptionStatus} from '@/lib/subscription';
import {forEachConcurrent} from '@/lib/for-each-concurrent';
import {liveAnalysisCampaigns,analysisCatalog,dailyAnalysis,placementAnalysis,validateAnalysisRows,type AnalysisResponse} from '@/lib/performance-monitor/analysis';
import {buildDrilldownEntity} from '@/lib/performance-monitor/drilldown';
import {creativeStories} from '@/lib/performance-monitor/insight-stories';
import {insightPeriods} from '@/lib/performance-monitor/insight-periods';
export const maxDuration=180;
const input=z.object({kind:z.enum(['trends','placements','creatives']),campaignIds:z.array(z.string().regex(/^\d+$/).max(40)).min(1).max(100).nullable(),checkedAt:z.string().datetime(),page:z.number().int().min(0).max(1249).default(0),search:z.string().trim().max(100).default(''),selectedPeriodOnly:z.boolean().default(false),dateRange:z.object({start:z.string(),end:z.string()}).strict().optional()}).strict().refine(value=>!value.dateRange||value.selectedPeriodOnly).refine(value=>value.campaignIds===null||new Set(value.campaignIds).size===value.campaignIds.length);
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}) {
  const session=await auth();if(!session?.user)return NextResponse.json({error:'Unauthorized'},{status:401});
  try {
    const client=await prisma.client.findUnique({where:{id:(await params).id},include:{user:true}});
    if(!client||client.userId!==session.user.id)throw new ServiceError('Not found',404);
    const parsed=input.safeParse(await req.json().catch(()=>null));if(!parsed.success)throw new ServiceError('Choose a valid analysis and campaign selection.');
    const selected=parsed.data,limited=await enforceRateLimit('meta-performance-insights',session.user.id,18,60);if(limited)return limited;
    const owner=await resolveClientUser(client.user,client);
    if(!owner.emailVerified||getSubscriptionStatus(owner).isBlocked)throw new ServiceError('An active verified account is required.',403);
    const snapshot=readPerformanceSnapshot(client.performanceMonitorSnapshot,client);
    if(!snapshot?.facts||snapshot.checkedAt!==selected.checkedAt)throw new ServiceError('The comparison changed. Refresh the dashboard and retry this section.',409);
    let periods={periodA:snapshot.facts.periodA,periodB:snapshot.facts.periodB};
    if(selected.dateRange)try{periods=insightPeriods(client.timezone??'UTC',selected.dateRange);}catch(error){throw new ServiceError(error instanceof Error?error.message:'Choose valid dates.');}
    const campaigns=snapshot.facts.campaigns.filter(row=>selected.campaignIds===null||selected.campaignIds.includes(row.id??''));
    if(!campaigns.length||campaigns.some(row=>!row.id||!/^\d+$/.test(row.id))||(selected.campaignIds!==null&&campaigns.length!==selected.campaignIds.length))throw new ServiceError('Choose campaigns from the current comparison.');
    const campaignMap=new Map(campaigns.map(row=>[row.id!,row])),ids=new Set(campaignMap.keys());
    if(!owner.metaAdsEnabled||!owner.metaAccessToken||!client.metaAdAccountId)throw new ServiceError('Reconnect Meta Ads in Client settings.');
    const token=await ensureFreshMetaAccessToken({accessToken:decryptMetaToken(owner.metaAccessToken),tokenExpiresAt:owner.metaTokenExpiresAt});
    if(token.refreshed)await updateResolvedProviderUser({where:{id:session.user.id},data:{metaAccessToken:encryptMetaToken(token.accessToken),metaTokenExpiresAt:token.tokenExpiresAt}},owner);
    const fetchPeriod=async(period:typeof periods.periodA,kind:typeof selected.kind|'platforms'|'totals'=selected.kind)=>{
      const scope=[...ids],batches=Array.from({length:Math.ceil(scope.length/100)},(_,index)=>scope.slice(index*100,index*100+100)),output:MetaInsightRow[][]=new Array(batches.length);
      await forEachConcurrent(batches.map((campaignIds,index)=>({campaignIds,index})),3,async({campaignIds,index})=>{output[index]=await fetchMetaAnalysisInsights({accessToken:token.accessToken,adAccountId:client.metaAdAccountId!,sinceIso:period.startIso,untilIso:period.endIso,kind,campaignIds});});
      const rows=output.flat();if(rows.length>10000)throw new ServiceError('This analysis is too large. Select fewer campaigns.',422);return rows;
    };
    const requests=await Promise.allSettled([fetchPeriod(periods.periodA),selected.selectedPeriodOnly?Promise.resolve([]):fetchPeriod(periods.periodB),selected.kind!=='creatives'?fetchPeriod(periods.periodA,'totals'):Promise.resolve([]),selected.kind==='placements'?fetchPeriod(periods.periodA,'platforms'):Promise.resolve([])]);
    if((requests[0].status==='rejected'&&!(selected.kind==='placements'&&requests[3].status==='fulfilled'))||(requests[1].status==='rejected'&&selected.kind!=='placements'))throw new ServiceError('Meta could not complete this analysis. Retry this section, or select fewer campaigns.',502);
    const a=requests[0].status==='fulfilled'?requests[0].value:[],b=requests[1].status==='fulfilled'?requests[1].value:[];
    try{validateAnalysisRows(a,selected.kind,periods.periodA,ids);validateAnalysisRows(b,selected.kind,periods.periodB,ids);}catch{throw new ServiceError('Meta returned incomplete, duplicate or out-of-scope analysis data. Refresh and retry.',502);}
    const result:AnalysisResponse={kind:selected.kind,sourceCheckedAt:snapshot.checkedAt,fetchedAt:new Date().toISOString(),periodA:periods.periodA,periodB:periods.periodB,metrics:analysisCatalog(campaigns),warnings:[]};
    if(requests[0].status==='rejected')result.warnings.push('Placement detail could not load. Native platform totals are shown.');
    let liveCampaigns=campaignMap;
    if(selected.kind!=='creatives'){
      try{if(requests[2].status==='rejected')throw requests[2].reason;const totals=requests[2].value;validateAnalysisRows(totals,'totals',periods.periodA,ids);liveCampaigns=liveAnalysisCampaigns(totals,campaignMap);}catch{liveCampaigns=liveAnalysisCampaigns([],campaignMap);result.warnings.push('Campaign result totals could not be refreshed. Available delivery data is shown.');}
    }
    if(selected.kind==='trends'){
      result.current=dailyAnalysis(a,result.periodA,liveCampaigns,result.metrics);
      result.previous=dailyAnalysis(b,result.periodB,campaignMap,result.metrics,true);
    }else if(selected.kind==='placements'){
      result.buckets=placementAnalysis(a,b,liveCampaigns,result.metrics,false,selected.selectedPeriodOnly);
      try{if(requests[3].status==='rejected')throw requests[3].reason;const native=requests[3].value;validateAnalysisRows(native,'platforms',periods.periodA,ids);result.platforms=placementAnalysis(native,b,liveCampaigns,result.metrics,true,selected.selectedPeriodOnly);}catch{if(requests[0].status==='rejected')throw new ServiceError('Meta could not load platform or placement data. Retry this section.',502);result.platforms=placementAnalysis(a,b,liveCampaigns,result.metrics,true,selected.selectedPeriodOnly);result.warnings.push('Native platform totals could not load. Confirmed placement aggregates are shown instead.');}
    }
    else {
      const previous=new Map(b.map(row=>[row.ad_id!,row]));
      const all=a.filter(row=>Number(row.spend)>0&&(!selected.search||[row.ad_name,row.campaign_name,row.adset_name,row.ad_id].some(text=>text?.toLowerCase().includes(selected.search.toLowerCase())))).sort((x,y)=>Number(y.spend)-Number(x.spend)||x.ad_id!.localeCompare(y.ad_id!));

      const configs=new Map<string,MetaAdSetReportingConfig>();let wrongScope=false,partial=false;
      await forEachConcurrent([...new Set(all.map(row=>row.adset_id!))],4,async id=>{
        try{const [config]=await fetchMetaAdSetReportingConfigs(token.accessToken,[id],false,true);const parent=all.find(row=>row.adset_id===id)!;
          if(!config?.campaign_id||!config.account_id)throw Error('Scope unavailable');
          if(config.account_id.replace(/^act_/,'')!==client.metaAdAccountId!.replace(/^act_/,'')||config.campaign_id!==parent.campaign_id){wrongScope=true;return;}configs.set(id,config);
        }catch{partial=true;}
      });
      if(wrongScope)throw new ServiceError('An ad set does not belong to the selected campaign/account.',403);
      const ranked=all.map(row=>({row,entity:buildDrilldownEntity(row.ad_id!,'ad',row,previous.get(row.ad_id!),configs.get(row.adset_id!))})).sort((a,b)=>{
        const x=a.entity.comparison.current.results,y=b.entity.comparison.current.results;
        return (x==null?1:0)-(y==null?1:0)||(y??0)-(x??0)||Number(b.row.spend)-Number(a.row.spend)||a.row.ad_id!.localeCompare(b.row.ad_id!);
      });
      result.stories=creativeStories(ranked.map(({row,entity})=>({entity,campaignName:campaignMap.get(row.campaign_id!)!.name,campaignId:row.campaign_id})),client.currency);
      const pageSize=8,pages=Math.max(1,Math.ceil(ranked.length/pageSize)),page=Math.min(selected.page,pages-1),entries=ranked.slice(page*pageSize,(page+1)*pageSize),rows=entries.map(entry=>entry.row);
      result.creatives=entries.map(({row,entity})=>({entity,campaignName:campaignMap.get(row.campaign_id!)!.name,campaignId:row.campaign_id,details:null}));
      await forEachConcurrent(result.creatives,4,async creative=>{
        const row=rows.find(row=>row.ad_id===creative.entity.id)!;
        try{const details=await fetchMetaCreativeDetails(token.accessToken,row.ad_id!,{accountId:client.metaAdAccountId!,campaignId:row.campaign_id!,adsetId:row.adset_id!});creative.details=details;creative.entity.thumbnailUrl=details.thumbnailUrl;creative.entity.status=details.status;}catch(error){if(error instanceof ServiceError&&error.status===403)wrongScope=true;else partial=true;}
      });
      if(wrongScope)throw new ServiceError('A creative does not belong to the selected campaign/account.',403);
      if(partial)result.warnings.push('Some copy, previews or reporting goals are unavailable. Delivery metrics remain visible.');
      result.page=page;result.pages=pages;result.total=all.length;
    }
    if(selected.kind!=='creatives'&&a.length&&campaigns.some(campaign=>campaign.resultAction===undefined)&&result.metrics.some(metric=>metric.family==='results'&&(selected.kind==='trends'?result.current!.every(point=>point.values[metric.key]==null):(result.platforms??[]).length>0&&result.platforms!.every(row=>row.current[metric.key]==null))))result.warnings.push('Some saved campaigns are missing result definitions. Refresh the main dashboard to update them.');
    const latest=await prisma.client.findUnique({where:{id:client.id},select:{performanceMonitorSnapshot:true,metaAdAccountId:true,userId:true,currency:true,timezone:true,performanceWindowDays:true,performanceCustomStart:true,performanceCustomEnd:true}});
    if(latest?.userId!==session.user.id||latest?.metaAdAccountId!==client.metaAdAccountId||latest?.performanceMonitorSnapshot!==client.performanceMonitorSnapshot||latest.currency!==client.currency||latest.timezone!==client.timezone||latest.performanceWindowDays!==client.performanceWindowDays||latest.performanceCustomStart!==client.performanceCustomStart||latest.performanceCustomEnd!==client.performanceCustomEnd)throw new ServiceError('The comparison changed. Refresh the dashboard and retry this section.',409);
    return NextResponse.json(result,{headers:{'Cache-Control':'private, no-store'}});
  }catch(error){return apiErrorResponse(error,'performance:insights');}
}
