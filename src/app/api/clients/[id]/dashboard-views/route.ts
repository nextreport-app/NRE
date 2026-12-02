import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ServiceError } from "@/lib/service-error";
import { apiErrorResponse } from "@/lib/api-error";
import { dashboardFiltersSchema,parseDashboardViews,savedViewSchema } from "@/lib/performance-monitor/explorer";
import {readCustomization} from "@/lib/performance-monitor/customization";
const headers={"Cache-Control":"private, no-store"};
const input=z.object({id:z.string().uuid().optional(),name:z.string().trim().min(1).max(70),filters:dashboardFiltersSchema}).strict();
async function owned(id:string,userId:string){const c=await prisma.client.findUnique({where:{id}});if(!c||c.userId!==userId)throw new ServiceError('Not found',404);return c;}
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
 const session=await auth();if(!session?.user)return NextResponse.json({error:'Unauthorized'},{status:401});
 try{const c=await owned((await params).id,session.user.id);return NextResponse.json({views:parseDashboardViews(c.metaDashboardViews,c.metaAdAccountId)}, {headers});}catch(e){return apiErrorResponse(e,'dashboard-views:get');}
}
async function change(req:Request,params:Promise<{id:string}>,remove:boolean){
 const session=await auth();if(!session?.user)return NextResponse.json({error:'Unauthorized'},{status:401});
 try{const c=await owned((await params).id,session.user.id);if(!c.metaAdAccountId)throw new ServiceError('Link a Meta account first.');
 const views=parseDashboardViews(c.metaDashboardViews,c.metaAdAccountId);
 const body=await req.json().catch(()=>null);
 if(remove){const parsed=z.object({id:z.string().uuid()}).strict().safeParse(body);if(!parsed.success)throw new ServiceError('Choose a saved view.');const index=views.findIndex(v=>v.id===parsed.data.id);if(index<0)throw new ServiceError('View not found',404);views.splice(index,1);}
 else{const parsed=input.safeParse(body);if(!parsed.success)throw new ServiceError('Choose a name and valid filters.');const index=views.findIndex(v=>v.id===parsed.data.id);if(views.some(v=>v.id!==parsed.data.id&&v.name.toLowerCase()===parsed.data.name.toLowerCase()))throw new ServiceError('A view with this name already exists.',409);if(parsed.data.id&&index<0)throw new ServiceError('View not found',404);if(index<0&&views.length>=20)throw new ServiceError('You can save up to 20 views per client.');const view=savedViewSchema.parse({...parsed.data,id:parsed.data.id??crypto.randomUUID()});if(index>=0)views[index]=view;else views.push(view);}
 const updated=await prisma.client.updateMany({where:{id:c.id,userId:session.user.id,metaAdAccountId:c.metaAdAccountId,metaDashboardViews:c.metaDashboardViews},data:{metaDashboardViews:JSON.stringify({accountId:c.metaAdAccountId,views,...(c.metaDashboardViews?{customization:readCustomization(c.metaDashboardViews,c.metaAdAccountId)??undefined}: {})})}});
 if(!updated.count)throw new ServiceError('Views changed in another tab. Reload saved views and try again.',409);
 return NextResponse.json({views},{headers});
 }catch(e){return apiErrorResponse(e,'dashboard-views:save');}
}
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){return change(req,params,false);}
export async function DELETE(req:Request,{params}:{params:Promise<{id:string}>}){return change(req,params,true);}
