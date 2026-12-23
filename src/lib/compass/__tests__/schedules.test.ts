import {beforeEach,afterEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({client:vi.fn(),upsert:vi.fn(),find:vi.fn(),update:vi.fn(),count:vi.fn(),delivery:vi.fn(),context:vi.fn(),queue:vi.fn(),send:vi.fn(),status:vi.fn(),ga:vi.fn(),gsc:vi.fn(),meta:vi.fn()}));
vi.mock("../../prisma",()=>({prisma:{client:{findFirst:m.client},compassSchedule:{upsert:m.upsert,findMany:m.find,updateMany:m.update,count:m.count},emailDelivery:{findFirst:m.delivery}}}));
vi.mock("../../subscription",()=>({getSubscriptionStatus:m.status}));
vi.mock("../../email-delivery",()=>({queueEmail:m.queue,deliverQueuedEmail:m.send}));
vi.mock("../../website-dashboard/service",()=>({refreshWebsiteDashboard:m.ga}));
vi.mock("../../search-console/service",()=>({refreshGscDashboard:m.gsc}));
vi.mock("../../performance-monitor/service",()=>({checkClientPerformance:m.meta}));
vi.mock("../service",()=>({loadCompassContext:m.context}));
import{saveCompassSchedule,compassScheduleView,runCompassSchedules}from"../schedules";
import{context}from"./fixture";
const now=new Date("2026-12-21T12:00Z");
const owner={email:"owner@test.com",emailVerified:now};
const client={id:"client",userId:"owner",timezone:"UTC",user:owner,accountName:"Example business"};
const settings={enabled:true,days:7 as const,time:"12:00",timezone:"UTC"};
const row=()=>({clientId:"client",...settings,cycleToken:"cycle",nextDueAt:now,client});
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(now);vi.clearAllMocks();m.client.mockResolvedValue(client);m.status.mockReturnValue({isBlocked:false});m.update.mockResolvedValue({count:1});m.count.mockResolvedValue(0);m.delivery.mockResolvedValue(null);const c=context();c.sources.forEach(s=>s.status="ready");m.context.mockResolvedValue(c);m.find.mockResolvedValue([row()]);m.send.mockResolvedValue({accepted:true});});
afterEach(()=>vi.useRealTimers());
it("is off by default and never exposes private user credentials",async()=>{const view=await compassScheduleView("client","owner");expect(view.settings.enabled).toBe(false);expect(view.recipient).toBe(owner.email);expect(view).not.toHaveProperty("user");expect(m.send).not.toHaveBeenCalled();});
it("enforces ownership and verified active account for opt-in, while allowing pause",async()=>{
 m.client.mockResolvedValue(null);await expect(saveCompassSchedule("other","owner",settings,now)).rejects.toMatchObject({status:404});expect(m.upsert).not.toHaveBeenCalled();
 m.client.mockResolvedValue(client);m.status.mockReturnValue({isBlocked:true});await expect(saveCompassSchedule("client","owner",settings,now)).rejects.toMatchObject({status:403});
 await saveCompassSchedule("client","owner",{...settings,enabled:false},now);expect(m.upsert).toHaveBeenCalledWith(expect.objectContaining({update:expect.objectContaining({enabled:false,nextDueAt:new Date("2026-12-22T12:00Z"),cycleToken:expect.any(String),leaseUntil:null})}));expect(m.send).not.toHaveBeenCalled();
});
it("claims a due schedule, queues one immutable owner briefing and advances without replaying missed days",async()=>{
 const result=await runCompassSchedules(now);expect(result).toMatchObject({checked:1,accepted:1,failed:0});
 expect(m.queue).toHaveBeenCalledWith(expect.objectContaining({key:"compass:client:2026-12-21",kind:"COMPASS_DAILY",userId:"owner",payload:expect.objectContaining({to:[owner.email],compassContext:expect.objectContaining({cycleToken:"cycle",day:"2026-12-21"})})}));
 expect(m.update).toHaveBeenLastCalledWith(expect.objectContaining({data:expect.objectContaining({nextDueAt:new Date("2026-12-22T12:00Z"),leaseUntil:null})}));expect(m.ga).not.toHaveBeenCalled();
});
it("does not send when another worker owns the lease or the account is blocked",async()=>{m.update.mockResolvedValue({count:0});await runCompassSchedules(now);expect(m.queue).not.toHaveBeenCalled();m.update.mockResolvedValue({count:1});m.status.mockReturnValue({isBlocked:true});await runCompassSchedules(now);expect(m.queue).not.toHaveBeenCalled();});
it("refreshes eligible stale data, preserving custom Meta ranges, and tolerates provider failure",async()=>{
 const c=context();c.sources.forEach(s=>s.status="stale");m.context.mockResolvedValue(c);m.client.mockResolvedValue({...client,ga4PropertyId:"p",gscSiteUrl:"s",metaAdAccountId:"a",performanceMonitorEnabled:true,performanceWindowDays:7,performanceCustomStart:"2026-12-01"});m.ga.mockRejectedValue(Error("private provider error"));await runCompassSchedules(now);expect(m.ga).toHaveBeenCalledWith("client","owner",7,now);expect(m.gsc).toHaveBeenCalled();expect(m.meta).not.toHaveBeenCalled();expect(m.queue).toHaveBeenCalled();expect(JSON.stringify(m.queue.mock.calls)).not.toContain("private provider error");
});
it("keeps a failed preparation due for recovery with a bounded retry lease",async()=>{m.context.mockRejectedValue(Error("database unavailable"));expect(await runCompassSchedules(now)).toMatchObject({failed:1});expect(m.update).toHaveBeenLastCalledWith(expect.objectContaining({data:expect.objectContaining({leaseUntil:new Date("2026-12-21T12:05Z")})}));expect(m.send).not.toHaveBeenCalled();});

it("does not replay yesterday's missed briefing before today's chosen time",async()=>{
 const early=new Date("2026-12-21T06:00Z");vi.setSystemTime(early);m.find.mockResolvedValue([{...row(),nextDueAt:new Date("2026-12-20T12:00Z")}]);await runCompassSchedules(early);expect(m.queue).not.toHaveBeenCalled();expect(m.update).toHaveBeenLastCalledWith(expect.objectContaining({data:expect.objectContaining({nextDueAt:new Date("2026-12-21T12:00Z")})}));
});

it("drains a hundred due cached briefings in one tick instead of one per timer interval",async()=>{
 const pending=new Set(Array.from({length:100},(_,index)=>`client-${index}`));
 m.find.mockImplementation(async(args)=>[...pending].slice(0,args.take).map(id=>({...row(),clientId:id,client:{...client,id}})));
 m.update.mockImplementation(async(args)=>{if(args.data.nextDueAt)pending.delete(args.where.clientId);return {count:1};});
 m.count.mockImplementation(async()=>pending.size);
 expect(await runCompassSchedules(now)).toMatchObject({checked:100,accepted:100,failed:0,remaining:0});
 expect(new Set(m.queue.mock.calls.map(([intent])=>intent.key)).size).toBe(100);
});

it("limits concurrent evidence reads and leaves unstarted work due after the admission deadline",async()=>{
 let active=0,peak=0;
 const c=context();c.sources.forEach(source=>source.status="ready");
 m.find.mockImplementation(async(args)=>Array.from({length:5},(_,index)=>({...row(),clientId:`client-${index}`})).slice(0,args.take));
 m.context.mockImplementation(async()=>{active++;peak=Math.max(peak,active);await new Promise(resolve=>setTimeout(resolve,40000));active--;return c;});
 m.count.mockResolvedValue(3);
 const pending=runCompassSchedules(now);
 await vi.runAllTimersAsync();
 expect(await pending).toMatchObject({checked:2,accepted:2,remaining:3});
 expect(peak).toBe(2);
 expect(m.queue).toHaveBeenCalledTimes(2);
});

it("honors an exhausted shared tick budget without claiming or sending more work",async()=>{
 m.count.mockResolvedValue(1);
 expect(await runCompassSchedules(now,{deadlineAt:now.getTime()})).toMatchObject({checked:0,accepted:0,remaining:1});
 expect(m.update).not.toHaveBeenCalled();expect(m.queue).not.toHaveBeenCalled();expect(m.context).not.toHaveBeenCalled();
});
