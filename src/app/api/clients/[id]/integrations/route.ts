import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
import { integrationSettingsSchema } from "@/lib/validators/account";
import { isValidSlackWebhookUrl, isValidAutomationWebhookUrl } from "@/lib/report-notifications";
const schema = integrationSettingsSchema.extend({ useCustom: z.boolean() });
export async function PATCH(req: Request, { params }: { params: Promise<{id: string}> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({error:"Unauthorized"}, {status:401});
  const {id} = await params;
  try {
    const client = await prisma.client.findFirst({where:{id,userId:session.user.id},select:{id:true}});
    if (!client) return NextResponse.json({error:"Not found"}, {status:404});
    const parsed = schema.safeParse(await req.json().catch(()=>null));
    if (!parsed.success) return NextResponse.json({error:"Enter valid notification settings."}, {status:400});
    const {useCustom,slackWebhookUrl,automationWebhookUrl} = parsed.data;
    if (useCustom && slackWebhookUrl && !isValidSlackWebhookUrl(slackWebhookUrl)) return NextResponse.json({error:"Use a Slack incoming webhook URL."}, {status:400});
    if (useCustom && automationWebhookUrl && !isValidAutomationWebhookUrl(automationWebhookUrl)) return NextResponse.json({error:"Use an HTTPS automation webhook URL."}, {status:400});
    const saved = await prisma.client.updateMany({where:{id,userId:session.user.id},data:{
      reportNotificationsOverride:useCustom,
      slackWebhookUrl:useCustom ? slackWebhookUrl ?? null : null,
      automationWebhookUrl:useCustom ? automationWebhookUrl ?? null : null,
    }});
    if (!saved.count) return NextResponse.json({error:"Not found"}, {status:404});
    return NextResponse.json({ok:true});
  } catch (error) { return apiErrorResponse(error,"client:integrations"); }
}
