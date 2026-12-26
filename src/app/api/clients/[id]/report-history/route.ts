import {enforceRateLimit} from "@/lib/usage-rate-limit";
import {NextResponse} from "next/server";
import {z} from "zod";
import {auth} from "@/lib/auth";
import {prisma} from "@/lib/prisma";
import {apiErrorResponse} from "@/lib/api-error";
import {libraryPeriodFilter,LIBRARY_SOURCES,LIBRARY_REPORT_SELECT,LIBRARY_REPORT_TYPES,libraryReportDto} from "@/lib/report-library/model";
const schema=z.object({source:z.enum(LIBRARY_SOURCES).optional(),period:z.string().refine(v=>libraryPeriodFilter(v).length>0).optional(),before:z.iso.datetime(),beforeId:z.string().min(1).max(120),q:z.string().max(100).optional(),type:z.enum(LIBRARY_REPORT_TYPES).optional(),from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()}).strict();
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 const session=await auth();if(!session?.user?.id)return NextResponse.json({error:"Unauthorized"},{status:401});
 try{
  const {id}=await params;
  const client=await prisma.client.findFirst({where:{id,userId:session.user.id},select:{id:true}});
  if(!client)return NextResponse.json({error:"Client not found."},{status:404});
  const parsed=schema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if(!parsed.success)return NextResponse.json({error:"Invalid history filters."},{status:400});
  const input=parsed.data;
  const from=input.from?new Date(input.from+"T00:00:00Z"):undefined,to=input.to?new Date(input.to+"T23:59:59.999Z"):undefined;
  if((from&&!Number.isFinite(from.getTime()))||(to&&!Number.isFinite(to.getTime())))return NextResponse.json({error:"Invalid dates."},{status:400});
  const limited=await enforceRateLimit("report-history",session.user.id,120,60);if(limited)return limited;
  const reports=await prisma.report.findMany({where:{clientId:id,client:{userId:session.user.id},status:"COMPLETE",...(input.source?{platform:input.source}:{}),AND:[...libraryPeriodFilter(input.period),{OR:[{requiresApproval:false},{approvedAt:{not:null}}]},{OR:[{createdAt:{lt:new Date(input.before)}},{createdAt:new Date(input.before),id:{lt:input.beforeId}}]}],...(input.type?{reportType:input.type==="DAILY"||input.type==="DAY_BREAKDOWN"?{in:["DAILY","DAY_BREAKDOWN"]}:input.type}:{}),...(from||to?{createdAt:{...(from?{gte:from}:{}),...(to?{lte:to}:{})}}:{}),...(input.q?.trim()?{OR:[{displayName:{contains:input.q.trim(),mode:"insensitive"}},{client:{accountName:{contains:input.q.trim(),mode:"insensitive"}}}]}:{})},orderBy:[{createdAt:"desc"},{id:"desc"}],take:21,select:LIBRARY_REPORT_SELECT});
  const visible=reports.slice(0,20),last=visible.at(-1);
  return NextResponse.json({reports:visible.map(libraryReportDto),nextCursor:reports.length>20&&last?{id:last.id,createdAt:last.createdAt.toISOString()}:null},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){return apiErrorResponse(e,"report-history:read")}
}
