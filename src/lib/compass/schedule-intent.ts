import { createHash } from "node:crypto";
import type { CompassContext } from "./model";
import { prisma } from "../prisma";
import { getSubscriptionStatus } from "../subscription";
import { localDate } from "../report-schedules/calendar";
import { compassDeliveryKey } from "./schedule-model";
export type CompassMailContext = {clientId:string;cycleToken:string;day:string;preparedAt:string;evidenceDigest:string};
export const compassEvidenceDigest=(context:CompassContext)=>createHash("sha256").update(JSON.stringify({client:context.client,sources:context.sources})).digest("hex");
/** Checked on every queued attempt; pausing, deleting or changing settings revokes old intent. */
export async function compassEmailAllowed(key:string,userId:string|null,to:string[],context:CompassMailContext|undefined,now:Date) {
  if(!context)return false;
  const row=await prisma.compassSchedule.findUnique({where:{clientId:context.clientId},include:{client:{include:{user:true}}}});
  if(!row?.enabled || row.cycleToken!==context.cycleToken || row.client.userId!==userId)return false;
  const user=row.client.user,age=now.getTime()-Date.parse(context.preparedAt);
  const eligible = !!user.emailVerified && !getSubscriptionStatus(user).isBlocked && to.length===1 && to[0]===user.email
    && age>=0 && age<6*3600000 && localDate(now,row.timezone)===context.day && key===compassDeliveryKey(row.clientId,context.day);
  if(!eligible)return false;
  const {loadCompassContext}=await import("./service");
  if(row.days!==7&&row.days!==30)return false;
  const evidence=await loadCompassContext(row.client.userId,row.clientId,row.days,now);
  return compassEvidenceDigest(evidence)===context.evidenceDigest;
}
