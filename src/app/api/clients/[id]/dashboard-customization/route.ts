import {NextResponse} from 'next/server';
import {z} from 'zod';
import {auth} from '@/lib/auth';
import {prisma} from '@/lib/prisma';
import {ServiceError} from '@/lib/service-error';
import {apiErrorResponse} from '@/lib/api-error';
import {readPerformanceSnapshot} from '@/lib/performance-monitor/facts';
import {customizationSchema, readCustomization} from '@/lib/performance-monitor/customization';
import {validateSelection} from '@/lib/performance-monitor/explorer';
const headers={'Cache-Control':'private, no-store'};
const input=z.object({customization:customizationSchema,checkedAt:z.string().datetime()}).strict();
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}) {
  const session=await auth();if(!session?.user)return NextResponse.json({error:'Unauthorized'},{status:401});
  try {
    const c=await prisma.client.findUnique({where:{id:(await params).id}});
    if(!c||c.userId!==session.user.id)throw new ServiceError('Not found',404);
    return NextResponse.json({customization:readCustomization(c.metaDashboardViews,c.metaAdAccountId)},{headers});
  }catch(error){return apiErrorResponse(error,'dashboard-customization:get');}
}
export async function PUT(req:Request,{params}:{params:Promise<{id:string}>}) {
  const session=await auth();if(!session?.user)return NextResponse.json({error:'Unauthorized'},{status:401});
  try {
    const c=await prisma.client.findUnique({where:{id:(await params).id}});
    if(!c||c.userId!==session.user.id)throw new ServiceError('Not found',404);
    const body=input.safeParse(await req.json().catch(()=>null));
    if(!body.success)throw new ServiceError('Choose valid customization options.');
    if(!c.metaAdAccountId)throw new ServiceError('Link a Meta account first.');
    const snapshot=readPerformanceSnapshot(c.performanceMonitorSnapshot,c);
    if(!snapshot?.facts||snapshot.checkedAt!==body.data.checkedAt)throw new ServiceError('The comparison changed. Refresh before saving.',409);
    const value=body.data.customization;
    try{validateSelection(snapshot.facts,value.filters);}catch{throw new ServiceError('Choose campaigns and metrics from this comparison.');}
    const selected=new Set(value.filters.campaignIds??snapshot.facts.campaigns.map(row=>row.id));
    if([...value.adsets,...value.ads].some(row=>!selected.has(row.campaignId)))throw new ServiceError('Choose ad sets and ads from the selected campaigns.');
    const previous=c.metaDashboardViews?JSON.parse(c.metaDashboardViews):{};
    const sameAccount=typeof previous.accountId==='string'&&previous.accountId.replace(/^act_/,'')===c.metaAdAccountId.replace(/^act_/,'');
    const updated=await prisma.client.updateMany({where:{id:c.id,userId:session.user.id,metaAdAccountId:c.metaAdAccountId,metaDashboardViews:c.metaDashboardViews,performanceMonitorSnapshot:c.performanceMonitorSnapshot},data:{metaDashboardViews:JSON.stringify({accountId:c.metaAdAccountId,views:sameAccount&&Array.isArray(previous.views)?previous.views:[],customization:value})}});
    if(!updated.count)throw new ServiceError('Settings changed in another tab. Reload and try again.',409);
    return NextResponse.json({customization:value},{headers});
  }catch(error){return apiErrorResponse(error,'dashboard-customization:save');}
}
