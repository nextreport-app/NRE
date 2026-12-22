import {beforeEach,it,expect,vi} from "vitest";
vi.mock("../graph",async original=>({...await original<typeof import("../graph")>(),socialGraph:vi.fn()}));
import {socialGraph,SocialGraphError} from "../graph";
import {discoverTargetPages,createPageAccessCheck} from "../page-discovery";
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("SOCIAL_META_APP_ID","app");vi.stubEnv("SOCIAL_META_APP_SECRET","test-secret");});
it("discovers only explicitly granted Pages and never follows another app or user's grants",async()=>{
 vi.mocked(socialGraph).mockResolvedValueOnce({data:{is_valid:true,app_id:"app",user_id:"123",granular_scopes:[{scope:"pages_show_list",target_ids:["456","456","invalid"]},{scope:"ads_read",target_ids:["789"]}]}}).mockResolvedValueOnce({id:"456",name:"Cafe",access_token:"page"});
 expect(await discoverTargetPages("user","123")).toEqual([{id:"456",name:"Cafe",category:null,token:"page",instagramId:null,instagramUsername:null}]);
 expect(socialGraph).toHaveBeenCalledTimes(2);
 vi.mocked(socialGraph).mockResolvedValueOnce({data:{is_valid:true,app_id:"other",user_id:"123",granular_scopes:[{scope:"pages_show_list",target_ids:["456"]}]}});
 expect(await discoverTargetPages("user","123")).toEqual([]);
 vi.mocked(socialGraph).mockResolvedValueOnce({data:{is_valid:true,app_id:"app",user_id:"other"}}).mockResolvedValueOnce({id:"not-the-owner"});
 expect(await discoverTargetPages("user","123")).toEqual([]);
});
it("propagates temporary failures rather than treating them as removed Page access",async()=>{
 vi.mocked(socialGraph).mockRejectedValue(new SocialGraphError("network"));
 await expect(discoverTargetPages("user","123")).rejects.toMatchObject({kind:"network"});
});

it("discovers business-owned and client Pages when business access is already granted",async()=>{
 vi.mocked(socialGraph).mockImplementation(async(path)=>{
  if(path==="debug_token")return {data:{is_valid:true,app_id:"app",user_id:"123",granular_scopes:[]}};
  if(path==="me/assigned_pages")return {data:[]};
  if(path==="me/businesses")return {data:[{id:"900"}]};
  if(path==="900/owned_pages")return {data:[{id:"456",name:"Owned Page",access_token:"owned-token"}]};
  if(path==="900/client_pages")return {data:[{id:"789",name:"Client Page",access_token:"client-token"}]};
  throw Error(`Unexpected path ${path}`);
 });
 expect((await discoverTargetPages("user","123",["business_management"])).map(p=>p.name)).toEqual(["Owned Page","Client Page"]);
 expect(socialGraph).toHaveBeenCalledWith("me/businesses",expect.anything(),"user");
});
it("reads assigned Pages and never asks for business portfolios without that permission",async()=>{
 vi.mocked(socialGraph).mockResolvedValueOnce({data:{is_valid:true,app_id:"app",user_id:"123"}}).mockResolvedValueOnce({data:[{id:"456",name:"Assigned Page",access_token:"page-token"}]});
 expect((await discoverTargetPages("user","123")).map(p=>p.id)).toEqual(["456"]);
 expect(socialGraph).not.toHaveBeenCalledWith("me/businesses",expect.anything(),expect.anything());
});
it("accepts a business-scoped identity only after the same token confirms the connection owner",async()=>{
 vi.mocked(socialGraph).mockResolvedValueOnce({data:{is_valid:true,app_id:"app",user_id:"999",granular_scopes:[{scope:"pages_show_list",target_ids:["456"]}]}}).mockResolvedValueOnce({id:"123"}).mockResolvedValueOnce({id:"456",name:"Page",access_token:"token"});
 expect(await discoverTargetPages("user","123")).toHaveLength(1);
 expect(socialGraph).toHaveBeenCalledWith("me",{fields:"id"},"user");
});
it("paginates business Page lists using cursors and fails on incomplete lists",async()=>{
 vi.mocked(socialGraph).mockImplementation(async(path,params)=>{
  if(path==="debug_token")return {data:{is_valid:true,app_id:"app",user_id:"123"}};
  if(path==="me/assigned_pages")return {data:[]};
  if(path==="me/businesses")return {data:[{id:"900"}]};
  if(path==="900/owned_pages")return params.after ? {data:[{id:"789",access_token:"token2"}]} : {data:[{id:"456",access_token:"token1"}],paging:{next:"https://untrusted.test/token",cursors:{after:"next-page"}}};
  return {data:[]};
 });
 expect(await discoverTargetPages("user","123",["business_management"])).toHaveLength(2);
 expect(socialGraph).toHaveBeenCalledWith("900/owned_pages",expect.objectContaining({after:"next-page"}),"user");
});

it("connection checks contain counts and permission names, never credentials or Facebook identifiers",async()=>{
 const check=createPageAccessCheck(["business_management"],0);
 vi.mocked(socialGraph).mockImplementation(async(path)=>path==="debug_token"?{data:{is_valid:true,app_id:"app",user_id:"123",type:"USER"}}:{data:[]});
 await discoverTargetPages("private-user-token","123",["business_management"],check);
 const json=JSON.stringify(check);
 expect(json).not.toContain("private-user-token");expect(json).not.toContain("test-secret");expect(json).not.toContain('"123"');
 expect(check).toMatchObject({tokenType:"USER",tokenAppMatches:true,canonicalProfileMatches:true,directPages:0,assignedPages:0,businessPortfolios:0});
});
