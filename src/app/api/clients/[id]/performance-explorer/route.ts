import {NextResponse} from 'next/server';
import {z} from 'zod';
import {auth} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {apiErrorResponse} from '@/lib/api-error';
import {ServiceError} from '@/lib/service-error';
import {readPerformanceSnapshot} from '@/lib/performance-monitor/facts';
import {selectedCampaignFacts} from '@/lib/performance-monitor/explorer';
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
  let warning:string|null=null,scopeCheckedAt:string|null=null;
  // Saved campaign rows are authoritative for this comparison. Fresh Meta attribution can drift.
  // Such drift must not cancel an exclusion or mix fresh delivery metrics into saved totals.
  try {
    const token=await ensureFreshMetaAccessToken({accessToken:decryptMetaToken(owner.metaAccessToken),tokenExpiresAt:owner.metaTokenExpiresAt});
    if(token.refreshed)await updateResolvedProviderUser({where:{id:session.user.id},data:{metaAccessToken:encryptMetaToken(token.accessToken),metaTokenExpiresAt:token.tokenExpiresAt}},owner);
    const fetchPeriod=(period:typeof facts.periodA)=>fetchMetaPerformancePeriodInsights({accessToken:token.accessToken,adAccountId:c.metaAdAccountId!,level:'account',sinceIso:period.startIso,untilIso:period.endIso,campaignIds:parsed.data.campaignIds});
    const requests=await Promise.allSettled([fetchPeriod(facts.periodA),fetchPeriod(facts.periodB)]);
    if(requests.some(result=>result.status==='rejected'))throw Error('Scope unavailable');
    const [a,b]=requests.map(result=>result.status==='fulfilled'?result.value:[]);
    for(const [rows,key,period]of [[a,'current',facts.periodA],[b,'previous',facts.periodB]]as const){
      if(rows.length===0&&facts[key].spend===0&&facts[key].impressions===0)continue;
      if(rows.length!==1||rows[0].date_start!==period.startIso||rows[0].date_stop!==period.endIso||rows[0].spend==null||String(rows[0].spend).trim()===''||!Number.isFinite(Number(rows[0].spend))||Math.abs(Number(rows[0].spend)-facts[key].spend)>0.02||Number(rows[0].impressions)!==facts[key].impressions)throw Error('Scope changed');
    }
    // Only non-additive unique reach comes from the live scoped query; other values stay at the saved source time.
    const reach=(rows:typeof a)=>{
      const value=rows[0]?.reach;
      return (typeof value==='number'||typeof value==='string')&&String(value).trim()!==''&&Number.isFinite(Number(value))&&Number(value)>=0?Number(value):null;
    };
    const currentReach=reach(a),previousReach=reach(b);
    if(currentReach!==null)facts.current.reach=currentReach;
    if(previousReach!==null)facts.previous.reach=previousReach;
    if(currentReach!==null&&previousReach!==null)scopeCheckedAt=new Date().toISOString();
    else warning='Campaign selection applied. Unverified combined reach and frequency are shown as —.';
  }catch {
    warning='Campaign selection applied to saved comparison data. Unverified combined reach and frequency are shown as —.';
  }
  const latest=await prisma.client.findUnique({where:{id:c.id},select:{performanceMonitorSnapshot:true,metaAdAccountId:true,userId:true}});
  if(latest?.userId!==session.user.id||latest?.performanceMonitorSnapshot!==c.performanceMonitorSnapshot||latest.metaAdAccountId!==c.metaAdAccountId)throw new ServiceError('The comparison changed. Refresh and try again.',409);
  return NextResponse.json({facts,checkedAt:scopeCheckedAt,warning},{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){return apiErrorResponse(e,'performance-explorer:scope');}
}
