import {beforeEach,expect,it,vi}from"vitest";
const m=vi.hoisted(()=>({find:vi.fn(),load:vi.fn(),subscription:vi.fn()}));
vi.mock("../../prisma",()=>({prisma:{compassSchedule:{findUnique:m.find}}}));
vi.mock("../../subscription",()=>({getSubscriptionStatus:m.subscription}));
vi.mock("../service",()=>({loadCompassContext:m.load}));
import{compassEmailAllowed,compassEvidenceDigest}from"../schedule-intent";
import{context}from"./fixture";
const now=new Date("2026-12-21T12:00Z"),key="compass:client:2026-12-21";
const user={id:"owner",email:"owner@test.com",emailVerified:now};
const row=()=>({clientId:"client",cycleToken:"cycle",enabled:true,days:7,timezone:"UTC",client:{userId:"owner",user}});
const intent=()=>({clientId:"client",cycleToken:"cycle",day:"2026-12-21",preparedAt:now.toISOString(),evidenceDigest:compassEvidenceDigest(context())});
beforeEach(()=>{vi.clearAllMocks();m.find.mockResolvedValue(row());m.load.mockResolvedValue(context());m.subscription.mockReturnValue({isBlocked:false});});
it("permits only a current owned, opted-in, fresh, unchanged briefing",async()=>{expect(await compassEmailAllowed(key,"owner",[user.email],intent(),now)).toBe(true);});
it("revokes paused, changed, deleted, foreign-owner or changed-recipient queued mail",async()=>{
 for(const value of [null,{...row(),enabled:false},{...row(),cycleToken:"new"},{...row(),client:{userId:"other",user}}]){m.find.mockResolvedValue(value);expect(await compassEmailAllowed(key,"owner",[user.email],intent(),now)).toBe(false);}
 m.find.mockResolvedValue(row());expect(await compassEmailAllowed(key,"owner",["client@test.com"],intent(),now)).toBe(false);expect(await compassEmailAllowed(key,"owner",[user.email,"extra@test.com"],intent(),now)).toBe(false);
});
it("blocks expired accounts, unverified emails, stale/future intents and changed source evidence",async()=>{
 m.subscription.mockReturnValue({isBlocked:true});expect(await compassEmailAllowed(key,"owner",[user.email],intent(),now)).toBe(false);m.subscription.mockReturnValue({isBlocked:false});
 m.find.mockResolvedValue({...row(),client:{userId:"owner",user:{...user,emailVerified:null}}});expect(await compassEmailAllowed(key,"owner",[user.email],intent(),now)).toBe(false);m.find.mockResolvedValue(row());
 for(const preparedAt of ["2026-12-21T05:00Z","2026-12-21T13:00Z"]){expect(await compassEmailAllowed(key,"owner",[user.email],{...intent(),preparedAt},now)).toBe(false);}
 const changed=context();changed.sources[0].status="missing";m.load.mockResolvedValue(changed);expect(await compassEmailAllowed(key,"owner",[user.email],intent(),now)).toBe(false);
});
