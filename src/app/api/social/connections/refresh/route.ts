import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
import { ServiceError } from "@/lib/service-error";
import { decryptMetaToken } from "@/lib/meta-token-storage";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import { readSocialGrant } from "@/lib/social/oauth";
import { saveSocialPages } from "@/lib/social/save-pages";
export const maxDuration = 180;
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({error:"Unauthorized"},{status:401});
  const input=z.object({connectionId:z.string().min(1).max(100)}).strict().safeParse(await req.json().catch(()=>null));
  if (!input.success) return NextResponse.json({error:"Choose a social connection."},{status:400});
  try {
    const userId=session.user.id;
    const connection=await prisma.socialConnection.findFirst({where:{id:input.data.connectionId,userId}});
    if (!connection) throw new ServiceError("Not found",404);
    const limited=await enforceRateLimit("social-page-refresh",userId,3,60);
    if (limited) return limited;
    if (connection.tokenExpiresAt.getTime() <= Date.now()) throw new ServiceError("Reconnect Facebook to renew access.",409);
    const grant=await readSocialGrant(decryptMetaToken(connection.accessToken));
    if (grant.externalUserId !== connection.externalUserId) throw new ServiceError("Facebook profile changed. Reconnect this profile.",409);
    if (!grant.pages.length) throw new ServiceError("Meta returned no accessible Pages. Reconnect, choose Edit access and allow the Pages you manage. Ad-account access alone does not grant Page insights. If no Pages are offered, check your Facebook Page access or contact NextReport support.",422);
    await prisma.$transaction(async tx=>{
      const changed=await tx.socialConnection.updateMany({where:{id:connection.id,userId,accessToken:connection.accessToken,updatedAt:connection.updatedAt},data:{displayName:grant.name,scopes:JSON.stringify(grant.scopes)}});
      if (!changed.count) throw new ServiceError("This connection changed on another device. Refresh and retry.",409);
      await saveSocialPages(tx,connection.id,grant.pages);
    });
    return NextResponse.json({ok:true,pages:grant.pages.length},{headers:{"Cache-Control":"private, no-store"}});
  } catch(error) { return apiErrorResponse(error,"social:refresh-pages"); }
}
