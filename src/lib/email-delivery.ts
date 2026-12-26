import { compassEmailAllowed,type CompassMailContext } from "./compass/schedule-intent";
import { coachEmailIntent } from "./social/coach-reminders";
import {ArchivePreparationError,prepareArchiveFile,archiveAccepted,publishArchiveForDelivery} from "./report-archives/service";
import {recordScheduledDelivery,type RoutineDeliveryEvidence} from "./reporting-automation/service";
import {reportApprovalDigest} from "./report-schedules/approval";
import {recordReportSent} from "./report-reminders/completion";
import { reminderEmailStage } from "./report-reminders/model";
import { performanceAlertIntent } from "./performance-monitor/alert-intent";
import { scheduledDeliveryIsCurrent } from "./report-schedules/delivery-guard";
import { budgetAlertKey } from "./budget-alert-key";
import { budgetWindow, budgetSourcePresentation, readBudgetSnapshot } from "./budget-monitor-facts";
import { prisma } from "./prisma";
import { readReportFile } from "./storage";
import { FROM_ADDRESS, getResendClient } from "./email";
import { getSubscriptionStatus } from "./subscription";
import { isPerformanceFresh, readPerformanceSnapshot } from "./performance-monitor/facts";
export interface QueuedEmail { compassContext?:CompassMailContext; archiveToken?:string;routineDelivery?:RoutineDeliveryEvidence|null; to: string[]; cc?:string[];bcc?:string[];replyTo?:string;subject: string; text: string; html: string; templateSource?: string;reportContext?:{reportId:string;clientId:string;digest:string;attachPptx:boolean;message?:string;routineId?:string;routineCycleToken?:string} }
export interface EmailDeliveryResult { accepted: boolean; alreadyAccepted?: boolean; busy?: boolean; cancelled?: boolean; error?: string }
const LEASE_MS = 5 * 60_000;
const PROVIDER_IDEMPOTENCY_WINDOW_MS = 23 * 60 * 60_000;

export async function queueEmail(input: { key: string; kind: string; userId?: string; payload: QueuedEmail }) {
  // Never mutate a queued payload: provider retries with the same key require identical content.
  try {
    await prisma.emailDelivery.upsert({ where: { key: input.key }, create: { key: input.key, kind: input.kind, userId: input.userId, payloadJson: JSON.stringify(input.payload) }, update: {} });
  } catch (error) {
    // Prisma can emulate an empty-update upsert. A simultaneous insert of this
    // primary key already established the same immutable intent.
    if (!error || typeof error !== "object" || !("code" in error) || error.code !== "P2002") throw error;
  }
  return input.key;
}

export async function deliverQueuedEmail(key: string, now = new Date()): Promise<EmailDeliveryResult> {
  const row = await prisma.emailDelivery.findUnique({ where: { key } });
  if (!row) return { accepted: false, error: "Email intent was not found." };
  if (row.status === "ACCEPTED") return { accepted: true, alreadyAccepted: true };
  if (row.status === "CANCELLED") return { accepted: false, cancelled: true };
  if (row.status === "PENDING" && row.leaseUntil && row.leaseUntil > now) return { accepted: false, busy: true };
  if (row.status === "REVIEW") return { accepted: false, error: "Email delivery needs provider-log review." };
  if (row.status === "SENDING" && row.leaseUntil && row.leaseUntil > now) return { accepted: false, busy: true };
  // Queue creation is a conservative bound on the first request; retries must not reset the dedupe window.
  if (row.status === "SENDING" && row.lastAttemptAt && now.getTime() - row.createdAt.getTime() >= PROVIDER_IDEMPOTENCY_WINDOW_MS) {
    await prisma.emailDelivery.updateMany({ where: { key, status: "SENDING", leaseUntil: { lte: now } }, data: { status: "REVIEW", lastError: "Ambiguous send is older than the safe provider deduplication window; inspect Resend before retrying." } });
    return { accepted: false, error: "Email delivery needs provider-log review." };
  }
  if (row.userId && ["WELCOME", "TRIAL_ENDING", "TRIAL_EXPIRED"].includes(row.kind)) {
    const user = await prisma.user.findUnique({ where: { id: row.userId } });
    const expired = user ? user.trialEndsAt <= now : false;
    const obsolete = !user || user.planId !== "trial" || getSubscriptionStatus(user).isAdminOverride
      || (row.kind === "TRIAL_ENDING" && expired) || (row.kind === "TRIAL_EXPIRED" && (!expired || (user && now.getTime() - user.trialEndsAt.getTime() > 2 * 86400000))) || (row.kind === "WELCOME" && expired);
    if (obsolete) { await prisma.emailDelivery.update({ where: { key }, data: { status: "CANCELLED" } }); return { accepted: false, cancelled: true }; }
  }
  if (["SCHEDULE_NOTICE","SCHEDULE_CLIENT"].includes(row.kind)) {
    const id=row.key.split(":")[1];
    const run=id?await prisma.scheduledReportRun.findUnique({where:{id},include:{report:true,schedule:{include:{client:{include:{user:true}}}}}}):null;
    const payload=JSON.parse(row.payloadJson) as QueuedEmail;
    const valid=scheduledDeliveryIsCurrent(row.kind,row.key,row.userId,payload.to,run,payload.replyTo);
    if(!valid){const uncertain=row.kind === "SCHEDULE_CLIENT" && row.status === "SENDING";await prisma.emailDelivery.updateMany({where:{key,status:row.status},data:{status:uncertain?"REVIEW":"CANCELLED",leaseUntil:null,...(uncertain?{lastError:"The approved delivery changed after an uncertain send. Verify provider acceptance before another copy."}:{})}});return uncertain?{accepted:false,error:"Delivery needs verification before another email is prepared."}:{accepted:false,cancelled:true};}
  }
  if (row.kind === "BUDGET_ALERT") {
    const id = row.key.split(":")[1];
    const client = id ? await prisma.client.findUnique({ where: { id }, include: { user: true } }) : null;
    const snapshot = client ? readBudgetSnapshot(client.budgetMonitorSnapshot, client, now) : null;
    const payload = JSON.parse(row.payloadJson) as QueuedEmail;
    const window = client ? budgetWindow(client.timezone, now) : null;
    const target=client?.monthlyBudget && client.monthlyBudget>0 ? client.monthlyBudget : null;
    const presentation = client && target && snapshot?.facts && window
      ? budgetSourcePresentation(snapshot.facts, target, client.currency, window.days - window.completedDays, !client.monthlyBudget) : null;
    const age = snapshot ? now.getTime() - Date.parse(snapshot.checkedAt) : Infinity;
    const valid = client && !getSubscriptionStatus(client.user).isBlocked && !!client.user.emailVerified
      && payload.to.length === 1 && payload.to[0] === client.user.email && client.userId === row.userId
      && client.budgetMonitorEnabled && (client.budgetMonitorEmailEnabled || presentation?.tone === "critical")
      && !!client.monthlyBudget && snapshot?.facts?.alertable && !snapshot.error && age >= 0 && age < 26 * 3600000 && presentation
      && row.key === budgetAlertKey(client.id, snapshot.month, {...client,monthlyBudget:target??null,budgetSource:client.monthlyBudget ? "approved" : "meta"}, snapshot.facts.level, presentation.tone);
    if (!valid) { await prisma.emailDelivery.update({ where: { key }, data: { status: "CANCELLED" } }); return { accepted: false, cancelled: true }; }
  }
  if (row.kind === "PERFORMANCE_ALERT") {
    const id=row.key.split(":")[1];
    const client=id?await prisma.client.findUnique({where:{id},include:{user:true}}):null;
    const snapshot=client?readPerformanceSnapshot(client.performanceMonitorSnapshot,client,now):null;
    const payload=JSON.parse(row.payloadJson) as QueuedEmail;
    const intent = client && snapshot ? performanceAlertIntent(client.id, snapshot, client.performanceMonitorEmailEnabled) : null;
    const valid=client && !getSubscriptionStatus(client.user).isBlocked && !!client.user.emailVerified && client.userId===row.userId && client.performanceMonitorEnabled && isPerformanceFresh(snapshot,now) && intent && payload.to.length===1 && payload.to[0]===client.user.email && !client.performanceCustomStart && row.key===intent.key;
    if(!valid){await prisma.emailDelivery.update({where:{key},data:{status:"CANCELLED"}});return {accepted:false,cancelled:true};}
  }
  if (row.kind === "REPORT_REMINDER") {
    const [,clientId,token,stage] = row.key.split(":");
    const reminder = clientId ? await prisma.reportReminder.findUnique({where:{clientId},include:{client:{include:{user:true}}}}) : null;
    const payload = JSON.parse(row.payloadJson) as QueuedEmail;
    const valid = reminder?.enabled && reminder.emailEnabled && reminder.cycleToken === token
      && reminder.client.userId === row.userId && !!reminder.client.user.emailVerified
      && !getSubscriptionStatus(reminder.client.user).isBlocked
      && payload.to.length === 1 && payload.to[0] === reminder.client.user.email
            && reminderEmailStage(reminder,now) === stage;
    if (!valid) { await prisma.emailDelivery.update({where:{key},data:{status:"CANCELLED"}}); return {accepted:false,cancelled:true}; }
  }
  if(row.kind === "REPORT_MANUAL") {
    const payload=JSON.parse(row.payloadJson) as QueuedEmail,context=payload.reportContext;
    const report=context?await prisma.report.findFirst({where:{id:context.reportId,clientId:context.clientId,client:{userId:row.userId??""}},include:{client:{include:{user:true}}}}):null;
    const selectedRoutine = context?.routineId ? await prisma.reportingRoutine.findFirst({where:{id:context.routineId,clientId:context.clientId,client:{userId:row.userId??""},enabled:true,cycleToken:context.routineCycleToken??""}}) : null;
    const routineValid = !context?.routineId || !!selectedRoutine;
    const valid=routineValid&&report&&context&&row.key.startsWith(`report-manual:${report.id}:`)&&!report.requiresApproval&&report.status === "COMPLETE"&&(!!report.shareToken || !!(payload.archiveToken && row.archiveId))&&reportApprovalDigest(report)===context.digest&&!!report.client.user.emailVerified&&!getSubscriptionStatus(report.client.user).isBlocked&&payload.replyTo===report.client.user.email&&(!context.attachPptx||!!report.filePath);
    if(!valid){const uncertain=row.status === "SENDING";await prisma.emailDelivery.updateMany({where:{key,status:row.status},data:{status:uncertain?"REVIEW":"CANCELLED",leaseUntil:null,...(uncertain?{lastError:"The report changed after an ambiguous send. Verify delivery before retrying."}:{})}});return uncertain?{accepted:false,error:"Delivery needs verification before another email can be prepared."}:{accepted:false,cancelled:true};}
  }
  const archivePayload=JSON.parse(row.payloadJson) as QueuedEmail;
  if(archivePayload.archiveToken){
    const candidate=row.archiveId?await prisma.reportArchive.findFirst({where:{id:row.archiveId,publicToken:archivePayload.archiveToken,client:{userId:row.userId??""},revokedAt:null}}):null;
    const archive=candidate&&(candidate.expiresAt>now||(row.archivePreparedAt??row.createdAt).getTime()+candidate.retentionDays*86400000>now.getTime())?candidate:null;
    if(!archive){const uncertain=row.status === "SENDING";await prisma.emailDelivery.updateMany({where:{key,status:row.status},data:{status:uncertain?"REVIEW":"CANCELLED",leaseUntil:null,lastError:"The saved report link is no longer available. Review before preparing another email."}});return uncertain?{accepted:false,error:"Verify the earlier delivery before preparing another email."}:{accepted:false,cancelled:true};}
  }
  if (row.kind === "COACH_REMINDER") {
    const intent = await coachEmailIntent(row.key.split(":")[1] ?? "", now);
    const payload = JSON.parse(row.payloadJson) as QueuedEmail;
    if (!intent || intent.key !== row.key || intent.userId !== row.userId || payload.to.length !== 1 || payload.to[0] !== intent.to) {
      await prisma.emailDelivery.updateMany({ where: { key, status: row.status }, data: { status: "CANCELLED", leaseUntil: null } });
      return { accepted: false, cancelled: true };
    }
  }
  if (row.kind === "COMPASS_DAILY") {
    const payload = JSON.parse(row.payloadJson) as QueuedEmail;
    if (!await compassEmailAllowed(row.key,row.userId,payload.to,payload.compassContext,now)) {
      const uncertain=row.status === "SENDING";
      await prisma.emailDelivery.updateMany({where:{key,status:row.status},data:{status:uncertain?"REVIEW":"CANCELLED",leaseUntil:null}});
      return uncertain?{accepted:false,error:"Compass delivery needs provider-log review."}:{accepted:false,cancelled:true};
    }
  }
  if (!process.env.RESEND_API_KEY?.trim()) return { accepted: false, error: "Email sending is not configured." };
  // lastAttemptAt is also the claim identity; a stale sender cannot overwrite a newer claim.
  const claimTime = new Date(now.getTime());
  const leaseUntil = new Date(now.getTime() + LEASE_MS);
  const claimed = await prisma.emailDelivery.updateMany({ where: { key, OR: [{ status: "PENDING", OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] }, { status: "SENDING", leaseUntil: { lte: now } }] }, data: { status: "SENDING", attempts: { increment: 1 }, lastAttemptAt: claimTime, leaseUntil } });
  if (!claimed.count) return { accepted: false, busy: true };
  let providerAttempted=false;
  try {
    const payload = JSON.parse(row.payloadJson) as QueuedEmail;
    const {templateSource,reportContext,archiveToken,routineDelivery,compassContext:_compassContext,...message}=payload;
    void _compassContext; // Internal intent metadata must never reach the email provider.
    const archivedBytes=archiveToken && row.archiveId ? await prepareArchiveFile(row.archiveId,now) : undefined;
    let attachments;
    if(row.kind === "REPORT_MANUAL" && reportContext?.attachPptx){
      const report=await prisma.report.findFirst({where:{id:reportContext.reportId,clientId:reportContext.clientId,client:{userId:row.userId??""}}});
      if(!report||report.requiresApproval||report.status!=="COMPLETE"||!report.filePath||reportApprovalDigest(report)!==reportContext.digest)throw Error("The reviewed report changed before attachment preparation.");
      const bytes=archivedBytes??await readReportFile(report.filePath);if(bytes.length>20*1024*1024)throw Error("The PowerPoint is too large to attach. Prepare a link-only email instead.");
      attachments=[{filename:(report.fileName??"Performance report.pptx").replace(/[\\/\r\n"<>]/g,"_"),content:bytes.toString("base64"),contentType:"application/vnd.openxmlformats-officedocument.presentationml.presentation"}];
    }
    if (row.kind === "SCHEDULE_CLIENT") {
      const run=await prisma.scheduledReportRun.findUnique({where:{id:row.key.split(":")[1]},include:{report:true,schedule:{include:{client:{include:{user:true}}}}}});
      if(!scheduledDeliveryIsCurrent(row.kind,row.key,row.userId,message.to,run,message.replyTo)||!run?.report?.filePath)throw Error("The approved report is no longer available for delivery.");
      const bytes=archivedBytes??await readReportFile(run.report.filePath);
      if(bytes.length>20*1024*1024)throw Error("This report is too large to attach. Contact support before sending.");
      const filename=(run.report.fileName??"Performance report.pptx").replace(/[\\/\r\n"<>]/g,"_");
      attachments=[{filename,content:bytes.toString("base64"),contentType:"application/vnd.openxmlformats-officedocument.presentationml.presentation"}];
    }
    if (["TEMPLATE_RECEIPT","TEMPLATE_TEAM"].includes(row.kind)) {
      const request=templateSource ? await prisma.templateConversionRequest.findFirst({where:{id:templateSource,userId:row.userId??"",status:{not:"UPLOADING"}},include:{user:{select:{email:true}}}}) : null;
      if(!request || (row.kind==="TEMPLATE_RECEIPT" && (message.to.length!==1 || message.to[0]!==request.user.email))) {
        await prisma.emailDelivery.updateMany({where:{key,status:"SENDING",lastAttemptAt:claimTime},data:{status:"CANCELLED",leaseUntil:null}});
        return {accepted:false,cancelled:true};
      }
      const bytes=await readReportFile(request.sourcePath);
      if(bytes.length>4*1024*1024)throw new Error("Template attachment exceeds the upload limit.");
      const filename=request.originalFileName.replace(/[\\/\r\n"<>]/g,"_");
      attachments=[{filename,content:bytes.toString("base64"),contentType:"application/vnd.openxmlformats-officedocument.presentationml.presentation"}];
    }
    if(archiveToken&&row.archiveId)await publishArchiveForDelivery(row.archiveId,key,claimTime,now);
    providerAttempted=true;
    const { data, error } = await getResendClient().emails.send({ from: FROM_ADDRESS, replyTo: FROM_ADDRESS, ...message, ...(attachments ? {attachments}: {}) }, { idempotencyKey: key });
    if (error) {
      await prisma.emailDelivery.updateMany({ where: { key, status: "SENDING", lastAttemptAt: claimTime }, data: { status: "PENDING", leaseUntil, lastError: error.message.slice(0, 500) } });
      return { accepted: false, error: error.message };
    }
    if (!data?.id) throw new Error("Provider did not acknowledge this email.");
    const acceptedAt = new Date();
    await prisma.$transaction(async tx => {
      const accepted = await tx.emailDelivery.updateMany({ where: { key, status: "SENDING", lastAttemptAt: claimTime }, data: { status: "ACCEPTED", acceptedAt, providerId: data.id, leaseUntil: null, lastError: null } });
      if(accepted.count&&row.kind === "REPORT_MANUAL"&&reportContext){
        const report=await tx.report.findFirst({where:{id:reportContext.reportId,clientId:reportContext.clientId,client:{userId:row.userId??""}}});
        if(report){await tx.report.update({where:{id:report.id},data:{emailsSent:{increment:1}}});await recordReportSent(tx,report.clientId,acceptedAt,{source:"EMAIL",platform:report.platform,reportType:report.reportType,reportId:report.id,reportCreatedAt:report.createdAt,weekStart:report.weekStart,weekEnd:report.weekEnd,...(reportContext.routineId?{routineId:reportContext.routineId,expectedCycleToken:reportContext.routineCycleToken}:{})});}
      }
      if (accepted.count && row.kind === "SCHEDULE_CLIENT") {
        const run = await tx.scheduledReportRun.findUnique({where:{id:row.key.split(":")[1]},select:{scheduleId:true,schedule:{select:{clientId:true}},report:{select:{id:true,platform:true,reportType:true,createdAt:true}}}});
        if (run?.report) await recordScheduledDelivery(tx,run.scheduleId,run.schedule.clientId,acceptedAt,{source:"EMAIL",platform:run.report.platform,reportType:run.report.reportType,reportId:run.report.id,reportCreatedAt:run.report.createdAt},routineDelivery);
      }
      if(accepted.count && row.archiveId)await archiveAccepted(tx,row.archiveId,acceptedAt);
      if (accepted.count && row.userId && ["TRIAL_ENDING", "TRIAL_EXPIRED"].includes(row.kind)) await tx.user.updateMany({ where: { id: row.userId }, data: row.kind === "TRIAL_ENDING" ? { trialEndingEmailSentAt: new Date() } : { trialExpiredEmailSentAt: new Date() } });
    });
    return { accepted: true };
  } catch (err) {
    // Keep the lease/ambiguous state; retry with the same provider key, not a new message.
    const message = err instanceof Error ? err.message : "Email request failed.";
    if(err instanceof ArchivePreparationError && !providerAttempted){
      await prisma.emailDelivery.updateMany({where:{key,status:"SENDING",lastAttemptAt:claimTime},data:{status:row.status === "SENDING" ? "SENDING" : "PENDING",leaseUntil:row.status === "SENDING" ? leaseUntil : null,lastError:message.slice(0,500)}});
      return {accepted:false,error:message};
    }
    if(row.kind === "REPORT_MANUAL" && row.status === "PENDING" && !providerAttempted){
      await prisma.emailDelivery.updateMany({where:{key,status:"SENDING",lastAttemptAt:claimTime},data:{status:"CANCELLED",leaseUntil:null,lastError:message.slice(0,500)}}).catch(()=>{});
      return {accepted:false,cancelled:true,error:message};
    }
    await prisma.emailDelivery.updateMany({ where: { key, status: "SENDING", lastAttemptAt: claimTime }, data: { lastError: message.slice(0, 500) } }).catch(() => {});
    return { accepted: false, error: message };
  }
}

export async function retryPendingEmails(limit = 30, kinds?: string[]) {
  const rows = await prisma.emailDelivery.findMany({ where: { ...(kinds ? { kind: { in: kinds } } : {}), OR: [{ status: "PENDING", OR: [{ leaseUntil: null }, { leaseUntil: { lte: new Date() } }] }, { status: "SENDING", leaseUntil: { lte: new Date() } }] }, orderBy: { createdAt: "asc" }, take: limit });
  let accepted = 0, failed = 0;
  for (const row of rows) { const result = await deliverQueuedEmail(row.key); if (result.accepted) accepted++; else if (!result.cancelled && !result.busy) failed++; if (!result.cancelled && !result.busy) await new Promise(resolve => setTimeout(resolve, 550)); }
  return { checked: rows.length, accepted, failed };
}
