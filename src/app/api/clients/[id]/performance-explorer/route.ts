import {NextResponse} from 'next/server';
import {z} from 'zod';
import {auth} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {apiErrorResponse} from '@/lib/api-error';
import {ServiceError} from '@/lib/service-error';
import {readPerformanceSnapshot} from '@/lib/performance-monitor/facts';
import {selectedCampaignFacts} from '@/lib/performance-monitor/explorer';
import {enrichPerformanceMetrics} from '@/lib/performance-monitor/supplemental-metrics';
import {resolveClientUser,updateResolvedProviderUser} from '@/lib/client-provider-connections';
import {decryptMetaToken,encryptMetaToken} from '@/lib/meta-token-storage';
import {ensureFreshMetaAccessToken,fetchMetaPerformancePeriodInsights} from '@/lib/meta-api';
import {enforceRateLimit} from '@/lib/usage-rate-limit';
import {getSubscriptionStatus} from '@/lib/subscription';
export const maxDuration=180;
const input=z.object({campaignIds:z.array(z.string().regex(/^\d+$/)).min(1).max(100),checkedAt:z.string().datetime()}).strict();
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){
 const session=await auth();if(!session?.user)return NextResponse.json({error:'Unauthorized'},{status:401});
 try{
  const c=await prisma.client.findUnique({where:{id:(await params).id},include:{user:true}});if(!c||c.userId!==session.user.id)throw new ServiceError('Not found',404);
  const parsed=input.safeParse(await req.json().catch(()=>null));if(!parsed.success||new Set(parsed.data.campaignIds).size!==parsed.data.campaignIds.length)throw new ServiceError('Choose valid campaigns.');
  const limited=await enforceRateLimit('meta-explorer',session.user.id,12,60);if(limited)return limited;
  const owner=await resolveClientUser(c.user,c);if(!owner.emailVerified||getSubscriptionStatus(owner).isBlocked)throw new ServiceError('An active verified account is required.',403);
  const snapshot=readPerformanceSnapshot(c.performanceMonitorSnapshot,c);if(!snapshot?.facts||snapshot.checkedAt!==parsed.data.checkedAt)throw new ServiceError('The comparison changed. Refresh before applying filters.',409);
  let facts;try{facts=selectedCampaignFacts(snapshot.facts,parsed.data.campaignIds);}catch{throw new ServiceError('Choose campaigns from the current comparison.');}
  if(!owner.metaAdsEnabled||!owner.metaAccessToken||!c.metaAdAccountId)throw new ServiceError('Reconnect Meta Ads in Client settings.');
  const token=await ensureFreshMetaAccessToken({accessToken:decryptMetaToken(owner.metaAccessToken),tokenExpiresAt:owner.metaTokenExpiresAt});
  if(token.refreshed)await updateResolvedProviderUser({where:{id:session.user.id},data:{metaAccessToken:encryptMetaToken(token.accessToken),metaTokenExpiresAt:token.tokenExpiresAt}},owner);
  const fetchPeriod=(period:typeof facts.periodA)=>fetchMetaPerformancePeriodInsights({accessToken:token.accessToken,adAccountId:c.metaAdAccountId!,level:'account',sinceIso:period.startIso,untilIso:period.endIso,campaignIds:parsed.data.campaignIds});
  const [a,b]=await Promise.all([fetchPeriod(facts.periodA),fetchPeriod(facts.periodB)]);
  for(const [rows,key]of [[a,'current'],[b,'previous']]as const){
   if(rows.length===0&&facts[key].spend===0&&facts[key].impressions===0)continue;
   if(rows.length!==1||!Number.isFinite(Number(rows[0].spend))||Math.abs(Number(rows[0].spend)-facts[key].spend)>0.02||Number(rows[0].impressions)!==facts[key].impressions)throw new ServiceError('Meta data changed or the scope could not be verified. Refresh the comparison and apply filters again.',409);
  }
  enrichPerformanceMetrics(facts,{currentAccount:a,previousAccount:b});
  const latest=await prisma.client.findUnique({where:{id:c.id},select:{performanceMonitorSnapshot:true,metaAdAccountId:true,userId:true}});
  if(latest?.userId!==session.user.id||latest?.performanceMonitorSnapshot!==c.performanceMonitorSnapshot||latest.metaAdAccountId!==c.metaAdAccountId)throw new ServiceError('The comparison changed. Refresh and try again.',409);
  return NextResponse.json({facts,checkedAt:new Date().toISOString()},{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){return apiErrorResponse(e,'performance-explorer:scope');}
}
