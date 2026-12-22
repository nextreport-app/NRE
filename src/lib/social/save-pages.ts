import type { Prisma } from "@/generated/prisma/client";
import { ServiceError } from "../service-error";
import { encryptMetaToken } from "../meta-token-storage";
import type { SocialPageGrant } from "./oauth";
/** Call only with a complete, nonempty grant list inside the connection transaction. */
export async function saveSocialPages(tx: Prisma.TransactionClient, connectionId: string, pages: SocialPageGrant[]) {
  if (!pages.length) throw new ServiceError("No Page access was returned. Reconnect and choose your Pages.",422);
  for (const page of pages) await tx.socialProperty.upsert({
    where:{connectionId_pageId:{connectionId,pageId:page.id}},
    create:{connectionId,pageId:page.id,name:page.name,category:page.category,pageToken:encryptMetaToken(page.token),instagramId:page.instagramId,instagramUsername:page.instagramUsername},
    update:{name:page.name,category:page.category,pageToken:encryptMetaToken(page.token),instagramId:page.instagramId,instagramUsername:page.instagramUsername},
  });
  await tx.socialProperty.deleteMany({where:{connectionId,pageId:{notIn:pages.map(p=>p.id)}}});
}
