import {beforeEach,it,expect,vi} from "vitest";
const m=vi.hoisted(()=>({auth:vi.fn(),find:vi.fn(),update:vi.fn(),read:vi.fn(),save:vi.fn(),rate:vi.fn(),transaction:vi.fn()}));
vi.mock("@/lib/auth",()=>({auth:m.auth}));
vi.mock("@/lib/prisma",()=>({prisma:{socialConnection:{findFirst:m.find},$transaction:m.transaction}}));
vi.mock("@/lib/social/oauth",()=>({readSocialGrant:m.read}));
vi.mock("@/lib/social/save-pages",()=>({saveSocialPages:m.save}));
vi.mock("@/lib/meta-token-storage",()=>({decryptMetaToken:()=>"user-token"}));
vi.mock("@/lib/usage-rate-limit",()=>({enforceRateLimit:m.rate}));
import {POST} from "../social/connections/refresh/route";
const req=(connectionId="owned")=>new Request("https://app.test/api/social/connections/refresh",{method:"POST",body:JSON.stringify({connectionId})});
beforeEach(()=>{
 vi.resetAllMocks();m.auth.mockResolvedValue({user:{id:"owner"}});m.find.mockResolvedValue({id:"owned",externalUserId:"123",accessToken:"stored-encrypted-token",updatedAt:new Date(),tokenExpiresAt:new Date(Date.now()+100000)});
 m.update.mockResolvedValue({count:1});m.transaction.mockImplementation(run=>run({socialConnection:{updateMany:m.update}}));m.read.mockResolvedValue({externalUserId:"123",name:"Owner",scopes:["pages_show_list"],pages:[{id:"456"}]});
});
it("scopes refresh to the signed-in owner and never returns tokens",async()=>{
 const res=await POST(req());expect(res.status).toBe(200);expect(await res.json()).toEqual({ok:true,pages:1});
 expect(m.find).toHaveBeenCalledWith({where:{id:"owned",userId:"owner"}});
 expect(m.update.mock.calls[0][0].where).toMatchObject({userId:"owner",accessToken:"stored-encrypted-token"});expect(m.save).toHaveBeenCalledOnce();
});
it("does not mutate or erase saved Pages when discovery returns zero or a different user",async()=>{
 m.read.mockResolvedValueOnce({externalUserId:"123",scopes:["pages_show_list","pages_read_engagement"],pages:[]});expect((await POST(req())).status).toBe(422);expect(m.transaction).not.toHaveBeenCalled();
 m.read.mockResolvedValueOnce({externalUserId:"other",pages:[{id:"456"}]});expect((await POST(req())).status).toBe(409);expect(m.transaction).not.toHaveBeenCalled();
});
it("refuses stale writes after another device reconnects or disconnects",async()=>{
 m.update.mockResolvedValue({count:0});expect((await POST(req())).status).toBe(409);expect(m.save).not.toHaveBeenCalled();
});
it("rejects unauthenticated and foreign connections before provider calls",async()=>{
 m.auth.mockResolvedValueOnce(null);expect((await POST(req())).status).toBe(401);expect(m.find).not.toHaveBeenCalled();
 m.find.mockResolvedValueOnce(null);expect((await POST(req("foreign"))).status).toBe(404);expect(m.read).not.toHaveBeenCalled();
});
