import{beforeEach,expect,it,vi}from"vitest";
const m=vi.hoisted(()=>({auth:vi.fn(),guard:vi.fn(),limit:vi.fn(),load:vi.fn(),topic:vi.fn()}));
vi.mock("@/lib/auth",()=>({auth:m.auth}));vi.mock("@/lib/subscription-guard",()=>({requireActiveSubscription:m.guard}));vi.mock("@/lib/usage-rate-limit",()=>({enforceRateLimit:m.limit}));vi.mock("@/lib/compass/service",()=>({loadCompassContext:m.load}));vi.mock("@/lib/compass/question",()=>({compassTopic:m.topic}));
import{POST}from"../compass/route";import{context}from"@/lib/compass/__tests__/fixture";import{ServiceError}from"@/lib/service-error";
const request=(body:unknown={clientId:"client",question:"How are we doing?"},origin="https://nextreport.net")=>new Request("https://nextreport.net/api/compass",{method:"POST",headers:{origin,"Content-Type":"application/json"},body:JSON.stringify(body)});
beforeEach(()=>{vi.clearAllMocks();m.auth.mockResolvedValue({user:{id:"owner"}});m.guard.mockResolvedValue(null);m.limit.mockResolvedValue(null);m.load.mockResolvedValue(context());m.topic.mockResolvedValue({topic:"overview",method:"guided"});});
it("uses owner-scoped context and private noncacheable responses",async()=>{const r=await POST(request());expect(r.status).toBe(200);expect(m.load).toHaveBeenCalledWith("owner","client",7);expect(r.headers.get("cache-control")).toBe("private, no-store");expect((await r.json()).findings).toHaveLength(3);});
it("does not call AI for the automatic briefing",async()=>{expect((await POST(request({clientId:"client",question:"Briefing",brief:true}))).status).toBe(200);expect(m.topic).not.toHaveBeenCalled();});
it("rejects unauthenticated, cross-origin, invalid and oversized requests",async()=>{
 m.auth.mockResolvedValue(null);expect((await POST(request())).status).toBe(401);m.auth.mockResolvedValue({user:{id:"owner"}});
 expect((await POST(request(undefined,"https://foreign.test"))).status).toBe(403);
 expect((await POST(request({clientId:"client",days:90,question:"Question"}))).status).toBe(400);
 expect((await POST(request({clientId:"client",question:"x".repeat(7000)}))).status).toBe(413);expect(m.load).not.toHaveBeenCalled();
});
it("stops at subscription/rate/ownership checks before any AI call",async()=>{
 m.guard.mockResolvedValue(new Response("Blocked",{status:403}));expect((await POST(request())).status).toBe(403);m.guard.mockResolvedValue(null);
 m.limit.mockResolvedValue(new Response("Limited",{status:429}));expect((await POST(request())).status).toBe(429);m.limit.mockResolvedValue(null);
 m.load.mockRejectedValue(new ServiceError("Client not found.",404));expect((await POST(request({clientId:"foreign",question:"Unusual question"}))).status).toBe(404);expect(m.topic).not.toHaveBeenCalled();
});
