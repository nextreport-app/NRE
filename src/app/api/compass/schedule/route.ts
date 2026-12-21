import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { oauthAppOrigin } from "@/lib/app-base-url";
import { apiErrorResponse } from "@/lib/api-error";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import { compassScheduleSchema } from "@/lib/compass/schedule-model";
import { compassScheduleView,saveCompassSchedule } from "@/lib/compass/schedules";
const headers={"Cache-Control":"private, no-store"};
export async function GET(req:Request){
  const session=await auth();
  if(!session?.user?.id)return NextResponse.json({error:"Unauthorized"},{status:401});
  try{
    const id=new URL(req.url).searchParams.get("clientId");
    if(!id||id.length>120)return NextResponse.json({error:"Choose a client."},{status:400});
    return NextResponse.json(await compassScheduleView(id,session.user.id),{headers});
  }catch(e){return apiErrorResponse(e,"compass:schedule-read");}
}
export async function POST(req:Request){
  const session=await auth();
  if(!session?.user?.id)return NextResponse.json({error:"Unauthorized"},{status:401});
  try{
    if(req.headers.get("origin")!==oauthAppOrigin(req.url))return NextResponse.json({error:"Invalid origin"},{status:403});
    const limited=await enforceRateLimit("compass-schedule",session.user.id,10,60);if(limited)return limited;
    // Bound streamed input even when Content-Length is absent.
    const reader=req.body?.getReader();let bytes=0,text="";const decoder=new TextDecoder();
    if(reader)try{for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>3000){await reader.cancel();return NextResponse.json({error:"Settings are too large."},{status:413});}text+=decoder.decode(part.value,{stream:true});}text+=decoder.decode();}finally{reader.releaseLock();}
    const body=JSON.parse(text),keys=Object.keys(body);
    if(keys.some(k=>!["clientId","settings"].includes(k))||typeof body.clientId!=="string"||!body.clientId||body.clientId.length>120)return NextResponse.json({error:"Invalid settings."},{status:400});
    const parsed=compassScheduleSchema.safeParse(body.settings);if(!parsed.success)return NextResponse.json({error:parsed.error.issues[0]?.message??"Invalid settings."},{status:400});
    await saveCompassSchedule(body.clientId,session.user.id,parsed.data);
    return NextResponse.json(await compassScheduleView(body.clientId,session.user.id),{headers});
  }catch(e){if(e instanceof SyntaxError||e instanceof TypeError)return NextResponse.json({error:"Invalid settings."},{status:400});return apiErrorResponse(e,"compass:schedule-save");}
}
