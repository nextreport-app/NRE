import { randomUUID } from "node:crypto";
import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import { getSubscriptionStatus } from "../subscription";
import { localDate,localTimeToUtc } from "../report-schedules/calendar";
import { queueEmail,deliverQueuedEmail } from "../email-delivery";
import { loadCompassContext } from "./service";
import { answerCompass } from "./model";
import { buildCompassEmail } from "./briefing-email";
import { compassScheduleSchema,nextCompassAt,compassDeliveryKey,type CompassScheduleSettings } from "./schedule-model";
import { compassEvidenceDigest } from "./schedule-intent";
import { mapConcurrent } from "../concurrent-work";

const MAX_BRIEFINGS_PER_TICK = 100;
const BRIEFING_CONCURRENCY = 2;
const BRIEFING_ADMISSION_BUDGET_MS = 60_000;
export async function ownedCompassSchedule(clientId:string,userId:string) {
  const client=await prisma.client.findFirst({where:{id:clientId,userId},include:{user:true,compassSchedule:true}});
  if(!client)throw new ServiceError("Client not found.",404);
  return client;
}
export async function compassScheduleView(clientId:string,userId:string){
  const client=await ownedCompassSchedule(clientId,userId),row=client.compassSchedule;
  const delivery=await prisma.emailDelivery.findFirst({where:{kind:"COMPASS_DAILY",userId,key:{startsWith:`compass:${clientId}:`}},orderBy:{createdAt:"desc"},select:{status:true,createdAt:true,acceptedAt:true}});
  return {settings:row?{enabled:row.enabled,days:row.days,time:row.time,timezone:row.timezone}:{enabled:false,days:7,time:"12:00",timezone:client.timezone},recipient:client.user.email,nextDueAt:row?.enabled?row.nextDueAt:null,lastRunAt:row?.lastRunAt??null,lastOutcome:row?.lastOutcome??null,delivery};
}
export async function saveCompassSchedule(clientId:string,userId:string,input:CompassScheduleSettings,now=new Date()){
  const client=await ownedCompassSchedule(clientId,userId),settings=compassScheduleSchema.parse(input);
  if(settings.enabled && (!client.user.emailVerified || getSubscriptionStatus(client.user).isBlocked))throw new ServiceError("A verified email and active account are required to enable delivery.",403);
  const data={...settings,cycleToken:randomUUID(),nextDueAt:nextCompassAt(settings,now),leaseUntil:null};
  // Saving invalidates queued older settings, but never changes their immutable payload.
  await prisma.compassSchedule.upsert({where:{clientId},create:{clientId,...data},update:data});
}
async function refreshEvidence(clientId:string,userId:string,days:7|30,now:Date){
  const context=await loadCompassContext(userId,clientId,days,now);
  const client=await prisma.client.findFirst({where:{id:clientId,userId}});
  if(!client)throw new ServiceError("Client not found.",404);
  const jobs:Promise<unknown>[]=[];
  if(context.sources[1].status!=="ready" && client.ga4PropertyId) jobs.push(import("../website-dashboard/service").then(m=>m.refreshWebsiteDashboard(clientId,userId,days,now)));
  if(context.sources[2].status!=="ready" && client.gscSiteUrl) jobs.push(import("../search-console/service").then(m=>m.refreshGscDashboard(userId,clientId,days,now)));
  // Never overwrite a manually selected Meta range or enable a disconnected monitor.
  if(context.sources[0].status!=="ready" && client.performanceMonitorEnabled && client.metaAdAccountId && !client.performanceCustomStart && !client.performanceCustomEnd && (client.performanceWindowDays??7)===days) jobs.push(import("../performance-monitor/service").then(m=>m.checkClientPerformance(clientId,userId,now)));
  await Promise.allSettled(jobs);
  return loadCompassContext(userId,clientId,days,new Date(Math.max(now.getTime(),Date.now())));
}
export async function runCompassSchedules(now=new Date(),options:{deadlineAt?:number}={}){
  const deadlineAt=Math.min(Date.now()+BRIEFING_ADMISSION_BUDGET_MS,options.deadlineAt??Infinity);
  const rows=await prisma.compassSchedule.findMany({where:{enabled:true,nextDueAt:{lte:now},OR:[{leaseUntil:null},{leaseUntil:{lte:now}}]},include:{client:{include:{user:true}}},orderBy:{nextDueAt:"asc"},take:MAX_BRIEFINGS_PER_TICK});
  let checked=0,failed=0,accepted=0;
  await mapConcurrent(rows,BRIEFING_CONCURRENCY,async row=>{
    // Claim only work that can start in this tick. Unstarted rows stay due,
    // without a lease, for the next worker; active work finishes normally.
    if(Date.now()>=deadlineAt)return;
    const lease=new Date(now.getTime()+10*60000);
    const claim=await prisma.compassSchedule.updateMany({where:{clientId:row.clientId,enabled:true,cycleToken:row.cycleToken,nextDueAt:row.nextDueAt,OR:[{leaseUntil:null},{leaseUntil:{lte:now}}]},data:{leaseUntil:lease}});
    if(!claim.count)return;
    checked++;
    try{
      const user=row.client.user;
      let outcome="Account unavailable; briefing skipped.";
      const todayAt=localTimeToUtc(localDate(now,row.timezone),row.time,row.timezone);
      if(todayAt>now)outcome="Missed prior days skipped; waiting for today’s scheduled time.";
      if(todayAt<=now && user.emailVerified && !getSubscriptionStatus(user).isBlocked && (row.days===7||row.days===30)){
        const context=await refreshEvidence(row.clientId,row.client.userId,row.days,now),day=localDate(now,row.timezone),key=compassDeliveryKey(row.clientId,day);
        const payload={...buildCompassEmail(answerCompass(context,"overview"),user.email,day),compassContext:{clientId:row.clientId,cycleToken:row.cycleToken,day,preparedAt:now.toISOString(),evidenceDigest:compassEvidenceDigest(context)}};
        await queueEmail({key,kind:"COMPASS_DAILY",userId:row.client.userId,payload});
        const result=await deliverQueuedEmail(key,new Date(Math.max(now.getTime(),Date.now())));
        if(result.accepted)accepted++;
        if(result.error)failed++;
        outcome=result.accepted?"Accepted by email provider.":result.cancelled?"Delivery cancelled after settings or evidence changed.":"Queued; provider acknowledgement pending.";
      }
      await prisma.compassSchedule.updateMany({where:{clientId:row.clientId,cycleToken:row.cycleToken,leaseUntil:lease},data:{nextDueAt:nextCompassAt(row,new Date(Math.max(now.getTime(),Date.now()))),leaseUntil:null,lastRunAt:now,lastOutcome:outcome}});
    }catch{
      failed++;
      // Retain due time for recovery; a short lease prevents a hot error loop.
      await prisma.compassSchedule.updateMany({where:{clientId:row.clientId,cycleToken:row.cycleToken,leaseUntil:lease},data:{leaseUntil:new Date(now.getTime()+5*60000),lastRunAt:now,lastOutcome:"Briefing preparation failed; automatic retry pending."}});
    }
  });
  const remaining=await prisma.compassSchedule.count({where:{enabled:true,nextDueAt:{lte:now},OR:[{leaseUntil:null},{leaseUntil:{lte:now}}]}});
  return {checked,failed,accepted,remaining};
}
