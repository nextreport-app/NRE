import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({auth:vi.fn(),view:vi.fn(),save:vi.fn(),limit:vi.fn()}));
vi.mock("@/lib/auth",()=>({auth:m.auth}));
vi.mock("@/lib/usage-rate-limit",()=>({enforceRateLimit:m.limit}));
vi.mock("@/lib/app-base-url",()=>({oauthAppOrigin:()=>"https://nextreport.net"}));
vi.mock("@/lib/compass/schedules",()=>({compassScheduleView:m.view,saveCompassSchedule:m.save}));
import{GET,POST}from"../compass/schedule/route";
import{ServiceError}from"@/lib/service-error";
const body={clientId:"client",settings:{enabled:true,days:7,time:"12:00",timezone:"UTC"}};
const req=(value:unknown=body,origin="https://nextreport.net")=>new Request("https://nextreport.net/api/compass/schedule",{method:"POST",headers:{origin,"Content-Type":"application/json"},body:JSON.stringify(value)});
beforeEach(()=>{vi.clearAllMocks();m.auth.mockResolvedValue({user:{id:"owner"}});m.limit.mockResolvedValue(null);m.view.mockResolvedValue({settings:body.settings,recipient:"owner@test.com"});});
it("requires authentication and rejects foreign origins and unsupported recipients",async()=>{
 m.auth.mockResolvedValue(null);expect((await GET(new Request("https://nextreport.net/api/compass/schedule?clientId=client"))).status).toBe(401);expect((await POST(req())).status).toBe(401);m.auth.mockResolvedValue({user:{id:"owner"}});
 expect((await POST(req(body,"https://evil.test"))).status).toBe(403);expect((await POST(req({...body,settings:{...body.settings,to:"client@test.com"}}))).status).toBe(400);expect(m.save).not.toHaveBeenCalled();
});
it("bounds chunked input and rejects malformed bodies",async()=>{expect((await POST(req({clientId:"x".repeat(4000)}))).status).toBe(413);expect((await POST(req(null))).status).toBe(400);expect((await POST(req({...body,settings:{...body.settings,timezone:"not-a-zone"}}))).status).toBe(400);});
it("preserves owner isolation and rate-limit errors",async()=>{m.view.mockRejectedValue(new ServiceError("Client not found.",404));expect((await GET(new Request("https://nextreport.net/api/compass/schedule?clientId=other"))).status).toBe(404);expect(m.view).toHaveBeenCalledWith("other","owner");m.limit.mockResolvedValue(new Response(null,{status:429}));expect((await POST(req())).status).toBe(429);expect(m.save).not.toHaveBeenCalled();});
it("saves only for the authenticated owner and returns a private view, without sending",async()=>{const response=await POST(req());expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toBe("private, no-store");expect(m.save).toHaveBeenCalledWith("client","owner",body.settings);});
