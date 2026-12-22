import {it,expect,vi,beforeEach} from "vitest";
import {NextRequest} from "next/server";
const m=vi.hoisted(()=>({auth:vi.fn(),user:vi.fn(),grant:vi.fn(),transaction:vi.fn(),verify:vi.fn()}));
vi.mock("@/lib/auth",()=>({auth:m.auth}));
vi.mock("@/lib/prisma",()=>({prisma:{user:{findUnique:m.user},$transaction:m.transaction}}));
vi.mock("@/lib/social/oauth",()=>({SOCIAL_STATE_COOKIE:"state",verifySocialState:m.verify,completeSocialOAuth:m.grant}));
vi.mock("@/lib/subscription",()=>({getSubscriptionStatus:()=>({isBlocked:false})}));
import {GET} from "../social/meta/callback/route";
beforeEach(()=>{vi.resetAllMocks();m.auth.mockResolvedValue({user:{id:"owner"}});m.user.mockResolvedValue({emailVerified:new Date()});});
it("does not save or announce a successful connection when Meta returns no Pages",async()=>{
 m.grant.mockResolvedValue({externalUserId:"123",pages:[]});
 const res=await GET(new NextRequest("https://nextreport.net/api/social/meta/callback?code=test&state=test"));
 expect(res.headers.get("location")).toContain("social_error=no_pages");expect(res.headers.get("location")).not.toContain("social_connected=1");expect(m.transaction).not.toHaveBeenCalled();
});

it("does not report business connection success when Meta ignores the business permission request",async()=>{
 m.verify.mockReturnValue({businessAccess:true});
 m.grant.mockResolvedValue({externalUserId:"123",scopes:["pages_show_list"],pages:[{id:"456"}]});
 const res=await GET(new NextRequest("https://nextreport.net/api/social/meta/callback?code=test&state=test"));
 expect(res.headers.get("location")).toContain("social_error=business_access_required");expect(m.transaction).not.toHaveBeenCalled();
});
