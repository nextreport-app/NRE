import {NextResponse} from 'next/server';
import {z} from 'zod';
import {auth} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {apiErrorResponse} from '@/lib/api-error';
import {ServiceError} from '@/lib/service-error';
import {readPerformanceSnapshot} from '@/lib/performance-monitor/facts';
import {buildDrilldownEntity,scopedEntityRows,type DrilldownResponse} from '@/lib/performance-monitor/drilldown';
import {resolveClientUser,updateResolvedProviderUser} from '@/lib/client-provider-connections';
import {decryptMetaToken,encryptMetaToken} from '@/lib/meta-token-storage';
import {ensureFreshMetaAccessToken,fetchMetaAdPresentation,fetchMetaAdSetReportingConfigs,fetchMetaPerformancePeriodInsights,type MetaAdSetReportingConfig} from '@/lib/meta-api';
import {enforceRateLimit} from '@/lib/usage-rate-limit';
import {getSubscriptionStatus} from '@/lib/subscription';
import {forEachConcurrent} from '@/lib/for-each-concurrent';
export const maxDuration=180;
const input=z.object({campaignId:z.string().regex(/^\d+$/).max(40),level:z.enum(['adset','ad']),adsetId:z.string().regex(/^\d+$/).max(40).optional(),checkedAt:z.string().datetime(),page:z.number().int().min(0).max(2499).default(0),search:z.string().trim().max(100).default(''),includePrevious:z.boolean().default(false),catalogOnly:z.boolean().default(false),selectedPeriodOnly:z.boolean().default(false),entityIds:z.array(z.string().regex(/^\d+$/).max(40)).min(1).max(50).optional()}).strict().refine(v=>v.level==='ad'?!!v.adsetId:!v.adsetId).refine(v=>!v.selectedPeriodOnly||!v.includePrevious);
function checkScope(config:MetaAdSetReportingConfig,accountId:string,campaignId:string){if(!config.account_id||!config.campaign_id)throw new ServiceError('The ad set scope could not be confirmed.',502);if(config.account_id.replace(/^act_/,'')!==accountId.replace(/^act_/,'')||config.campaign_id!==campaignId)throw new ServiceError('The ad set does not belong to this campaign and account.',403);}
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){
 const session=await auth();if(!session?.user)return NextResponse.json({error:'Unauthorized'},{status:401});
 try{
  const client=await prisma.client.findUnique({where:{id:(await params).id},include:{user:true}});if(!client||client.userId!==session.user.id)throw new ServiceError('Not found',404);
  const parsed=input.safeParse(await req.json().catch(()=>null));if(!parsed.success)throw new ServiceError('Choose a campaign, level and valid comparison.');const selected=parsed.data;
  const limited=await enforceRateLimit('meta-drilldown',session.user.id,20,60);if(limited)return limited;
  const owner=await resolveClientUser(client.user,client);if(!owner.emailVerified||getSubscriptionStatus(owner).isBlocked)throw new ServiceError('An active verified account is required.',403);
  const snapshot=readPerformanceSnapshot(client.performanceMonitorSnapshot,client);if(!snapshot?.facts||snapshot.checkedAt!==selected.checkedAt)throw new ServiceError('The comparison changed. Refresh and open the drill-down again.',409);
  const campaign=snapshot.facts.campaigns.find(c=>c.id===selected.campaignId);if(!campaign)throw new ServiceError('Choose a campaign from this comparison.');
  if(!owner.metaAdsEnabled||!owner.metaAccessToken||!client.metaAdAccountId)throw new ServiceError('Reconnect Meta Ads in Client settings.');
  const token=await ensureFreshMetaAccessToken({accessToken:decryptMetaToken(owner.metaAccessToken),tokenExpiresAt:owner.metaTokenExpiresAt});
  if(token.refreshed)await updateResolvedProviderUser({where:{id:session.user.id},data:{metaAccessToken:encryptMetaToken(token.accessToken),metaTokenExpiresAt:token.tokenExpiresAt}},owner);
  const configs=new Map<string,MetaAdSetReportingConfig>();
  if(selected.adsetId){const [config]=await fetchMetaAdSetReportingConfigs(token.accessToken,[selected.adsetId],false,true);if(!config)throw new ServiceError('The ad set scope could not be confirmed.',502);checkScope(config,client.metaAdAccountId,selected.campaignId);configs.set(config.id,config);}
  const fetchPeriod=(period:typeof snapshot.facts.periodA)=>fetchMetaPerformancePeriodInsights({accessToken:token.accessToken,adAccountId:client.metaAdAccountId!,level:selected.level,campaignIds:[selected.campaignId],adsetId:selected.adsetId,sinceIso:period.startIso,untilIso:period.endIso});
  const [currentRequest,previousRequest]=await Promise.allSettled([fetchPeriod(snapshot.facts.periodA),selected.selectedPeriodOnly?Promise.resolve([]):fetchPeriod(snapshot.facts.periodB)]);
  if(currentRequest.status==='rejected')throw currentRequest.reason;if(previousRequest.status==='rejected')throw previousRequest.reason;
  const currentRows=currentRequest.value,previousRows=previousRequest.value;
  let a,b;try{a=scopedEntityRows(currentRows,selected,snapshot.facts.periodA);b=scopedEntityRows(previousRows,selected,snapshot.facts.periodB);}catch{throw new ServiceError('Meta returned incomplete, duplicate or out-of-scope drill-down data. Retry the comparison.',502);}
  const ids=[...new Set([...a.keys(),...b.keys()])].filter(id=>{
   const current=a.get(id),previous=b.get(id);const hasSpend=Number(current?.spend??0)>0||(selected.includePrevious&&Number(previous?.spend??0)>0);
   return hasSpend&&(!selected.entityIds||selected.entityIds.includes(id))&&(!selected.search||id.includes(selected.search)||[current?.ad_name,current?.adset_name,previous?.ad_name,previous?.adset_name].some(name=>name?.toLowerCase().includes(selected.search.toLowerCase())));
  }).sort((x,y)=>Number(a.get(y)?.spend??0)-Number(a.get(x)?.spend??0)||Number(b.get(y)?.spend??0)-Number(b.get(x)?.spend??0)||x.localeCompare(y));
  const pageSize=selected.entityIds?50:10,pages=Math.max(1,Math.ceil(ids.length/pageSize)),page=Math.min(selected.page,pages-1),pageIds=ids.slice(page*pageSize,(page+1)*pageSize),warnings:string[]=[];
  if(selected.level==='adset'&&!selected.catalogOnly){
   const failures:string[]=[];let wrongScope=false;
   await forEachConcurrent(pageIds,4,async id=>{try{const [config]=await fetchMetaAdSetReportingConfigs(token.accessToken,[id],false,true);if(!config)throw Error();checkScope(config,client.metaAdAccountId!,selected.campaignId);configs.set(id,config);}catch(error){if(error instanceof ServiceError&&error.status===403&&error.message.startsWith('The ad set'))wrongScope=true;failures.push(id);}});
   if(wrongScope)throw new ServiceError('The ad set does not belong to this campaign and account.',403);
   if(failures.length)warnings.push('Some ad-set goal settings could not load. Unconfirmed primary results remain unavailable.');
  }
  const entities=pageIds.map(id=>buildDrilldownEntity(id,selected.level,a.get(id),b.get(id),configs.get((a.get(id)??b.get(id))!.adset_id!)));
  if(selected.level==='ad'&&!selected.catalogOnly){
   let failed=false;await forEachConcurrent(entities,4,async entity=>{try{const presentation=await fetchMetaAdPresentation(token.accessToken,entity.id);entity.status=presentation.status;entity.thumbnailUrl=presentation.thumbnailUrl;}catch{failed=true;}});
   if(failed)warnings.push('Some creative previews or current delivery statuses are unavailable. Available metrics are still shown.');
  }
  const latest=await prisma.client.findUnique({where:{id:client.id},select:{performanceMonitorSnapshot:true,metaAdAccountId:true,userId:true}});
  if(latest?.userId!==session.user.id||latest?.performanceMonitorSnapshot!==client.performanceMonitorSnapshot||latest.metaAdAccountId!==client.metaAdAccountId)throw new ServiceError('The comparison changed. Refresh and open the drill-down again.',409);
  const response:DrilldownResponse={level:selected.level,campaignId:campaign.id!,campaignName:campaign.name,adsetId:selected.adsetId??null,adsetName:selected.adsetId?(currentRows[0]?.adset_name??previousRows[0]?.adset_name??'Ad set'):null,checkedAt:new Date().toISOString(),sourceCheckedAt:snapshot.checkedAt,periodA:snapshot.facts.periodA,periodB:snapshot.facts.periodB,entities,total:ids.length,page,pages,pageSize,warnings};
  return NextResponse.json(response,{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){return apiErrorResponse(error,'performance:drilldown');}
}
