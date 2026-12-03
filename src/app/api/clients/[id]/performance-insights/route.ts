import {NextResponse} from 'next/server';
import {z} from 'zod';
import {auth} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {apiErrorResponse} from '@/lib/api-error';
import {ServiceError} from '@/lib/service-error';
import {readPerformanceSnapshot} from '@/lib/performance-monitor/facts';
import {resolveClientUser,updateResolvedProviderUser} from '@/lib/client-provider-connections';
import {decryptMetaToken,encryptMetaToken} from '@/lib/meta-token-storage';
import {ensureFreshMetaAccessToken,fetchMetaAnalysisInsights,fetchMetaAdSetReportingConfigs,fetchMetaCreativeDetails,type MetaAdSetReportingConfig} from '@/lib/meta-api';
import {enforceRateLimit} from '@/lib/usage-rate-limit';
import {getSubscriptionStatus} from '@/lib/subscription';
import {forEachConcurrent} from '@/lib/for-each-concurrent';
import {analysisCatalog,dailyAnalysis,placementAnalysis,validateAnalysisRows,type AnalysisResponse} from '@/lib/performance-monitor/analysis';
import {buildDrilldownEntity} from '@/lib/performance-monitor/drilldown';
export const maxDuration=180;
const input=z.object({kind:z.enum(['trends','placements','creatives']),campaignIds:z.array(z.string().regex(/^\d+$/).max(40)).min(1).max(100).nullable(),checkedAt:z.string().datetime(),page:z.number().int().min(0).max(1249).default(0),search:z.string().trim().max(100).default(''),selectedPeriodOnly:z.boolean().default(false)}).strict().refine(value=>value.campaignIds===null||new Set(value.campaignIds).size===value.campaignIds.length);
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
    const campaigns=snapshot.facts.campaigns.filter(row=>selected.campaignIds===null||selected.campaignIds.includes(row.id??''));
    if(!campaigns.length||campaigns.some(row=>!row.id||!/^\d+$/.test(row.id))||(selected.campaignIds!==null&&campaigns.length!==selected.campaignIds.length))throw new ServiceError('Choose campaigns from the current comparison.');
    const campaignMap=new Map(campaigns.map(row=>[row.id!,row])),ids=new Set(campaignMap.keys());
    if(!owner.metaAdsEnabled||!owner.metaAccessToken||!client.metaAdAccountId)throw new ServiceError('Reconnect Meta Ads in Client settings.');
    const token=await ensureFreshMetaAccessToken({accessToken:decryptMetaToken(owner.metaAccessToken),tokenExpiresAt:owner.metaTokenExpiresAt});
    if(token.refreshed)await updateResolvedProviderUser({where:{id:session.user.id},data:{metaAccessToken:encryptMetaToken(token.accessToken),metaTokenExpiresAt:token.tokenExpiresAt}},owner);
    const fetchPeriod=(period:typeof snapshot.facts.periodA)=>fetchMetaAnalysisInsights({accessToken:token.accessToken,adAccountId:client.metaAdAccountId!,sinceIso:period.startIso,untilIso:period.endIso,kind:selected.kind,campaignIds:selected.campaignIds});
    const requests=await Promise.allSettled([fetchPeriod(snapshot.facts.periodA),selected.selectedPeriodOnly?Promise.resolve([]):fetchPeriod(snapshot.facts.periodB)]);
    if(requests[0].status==='rejected'||requests[1].status==='rejected')throw new ServiceError('Meta could not complete this analysis. Retry this section, or select fewer campaigns.',502);
    const a=requests[0].value,b=requests[1].value;
    try{validateAnalysisRows(a,selected.kind,snapshot.facts.periodA,ids);validateAnalysisRows(b,selected.kind,snapshot.facts.periodB,ids);}catch{throw new ServiceError('Meta returned incomplete, duplicate or out-of-scope analysis data. Refresh and retry.',502);}
    const result:AnalysisResponse={kind:selected.kind,sourceCheckedAt:snapshot.checkedAt,fetchedAt:new Date().toISOString(),periodA:snapshot.facts.periodA,periodB:snapshot.facts.periodB,metrics:analysisCatalog(campaigns),warnings:[]};
    if(selected.kind==='trends'){
      result.current=dailyAnalysis(a,result.periodA,campaignMap,result.metrics);
      result.previous=dailyAnalysis(b,result.periodB,campaignMap,result.metrics,true);
    }else if(selected.kind==='placements'){result.buckets=placementAnalysis(a,b,campaignMap,result.metrics,false,selected.selectedPeriodOnly);result.platforms=placementAnalysis(a,b,campaignMap,result.metrics,true,selected.selectedPeriodOnly);}
    else {
      const previous=new Map(b.map(row=>[row.ad_id!,row]));
      const all=a.filter(row=>Number(row.spend)>0&&(!selected.search||[row.ad_name,row.campaign_name,row.adset_name,row.ad_id].some(text=>text?.toLowerCase().includes(selected.search.toLowerCase())))).sort((x,y)=>Number(y.spend)-Number(x.spend)||x.ad_id!.localeCompare(y.ad_id!));
      const pageSize=8,pages=Math.max(1,Math.ceil(all.length/pageSize)),page=Math.min(selected.page,pages-1),rows=all.slice(page*pageSize,(page+1)*pageSize);
      const configs=new Map<string,MetaAdSetReportingConfig>();let wrongScope=false,partial=false;
      await forEachConcurrent([...new Set(rows.map(row=>row.adset_id!))],4,async id=>{
        try{const [config]=await fetchMetaAdSetReportingConfigs(token.accessToken,[id],false,true);const parent=rows.find(row=>row.adset_id===id)!;
          if(!config?.campaign_id||!config.account_id)throw Error('Scope unavailable');
          if(config.account_id.replace(/^act_/,'')!==client.metaAdAccountId!.replace(/^act_/,'')||config.campaign_id!==parent.campaign_id){wrongScope=true;return;}configs.set(id,config);
        }catch{partial=true;}
      });
      if(wrongScope)throw new ServiceError('An ad set does not belong to the selected campaign/account.',403);
      result.creatives=rows.map(row=>({entity:buildDrilldownEntity(row.ad_id!,'ad',row,previous.get(row.ad_id!),configs.get(row.adset_id!)),campaignName:campaignMap.get(row.campaign_id!)!.name,details:null}));
      await forEachConcurrent(result.creatives,4,async creative=>{
        const row=rows.find(row=>row.ad_id===creative.entity.id)!;
        try{const details=await fetchMetaCreativeDetails(token.accessToken,row.ad_id!,{accountId:client.metaAdAccountId!,campaignId:row.campaign_id!,adsetId:row.adset_id!});creative.details=details;creative.entity.thumbnailUrl=details.thumbnailUrl;creative.entity.status=details.status;}catch(error){if(error instanceof ServiceError&&error.status===403)wrongScope=true;else partial=true;}
      });
      if(wrongScope)throw new ServiceError('A creative does not belong to the selected campaign/account.',403);
      if(partial)result.warnings.push('Some copy, previews or reporting goals are unavailable. Delivery metrics remain visible.');
      result.page=page;result.pages=pages;result.total=all.length;
    }
    const latest=await prisma.client.findUnique({where:{id:client.id},select:{performanceMonitorSnapshot:true,metaAdAccountId:true,userId:true,currency:true,timezone:true,performanceWindowDays:true,performanceCustomStart:true,performanceCustomEnd:true}});
    if(latest?.userId!==session.user.id||latest?.metaAdAccountId!==client.metaAdAccountId||latest?.performanceMonitorSnapshot!==client.performanceMonitorSnapshot||latest.currency!==client.currency||latest.timezone!==client.timezone||latest.performanceWindowDays!==client.performanceWindowDays||latest.performanceCustomStart!==client.performanceCustomStart||latest.performanceCustomEnd!==client.performanceCustomEnd)throw new ServiceError('The comparison changed. Refresh the dashboard and retry this section.',409);
    return NextResponse.json(result,{headers:{'Cache-Control':'private, no-store'}});
  }catch(error){return apiErrorResponse(error,'performance:insights');}
}
