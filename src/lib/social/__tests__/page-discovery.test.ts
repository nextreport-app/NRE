import {beforeEach,it,expect,vi} from "vitest";
vi.mock("../graph",async original=>({...await original<typeof import("../graph")>(),socialGraph:vi.fn()}));
import {socialGraph,SocialGraphError} from "../graph";
import {discoverTargetPages} from "../page-discovery";
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("SOCIAL_META_APP_ID","app");vi.stubEnv("SOCIAL_META_APP_SECRET","test-secret");});
it("discovers only explicitly granted Pages and never follows another app or user's grants",async()=>{
 vi.mocked(socialGraph).mockResolvedValueOnce({data:{is_valid:true,app_id:"app",user_id:"123",granular_scopes:[{scope:"pages_show_list",target_ids:["456","456","invalid"]},{scope:"ads_read",target_ids:["789"]}]}}).mockResolvedValueOnce({id:"456",name:"Cafe",access_token:"page"});
 expect(await discoverTargetPages("user","123")).toEqual([{id:"456",name:"Cafe",category:null,token:"page",instagramId:null,instagramUsername:null}]);
 expect(socialGraph).toHaveBeenCalledTimes(2);
 vi.mocked(socialGraph).mockResolvedValueOnce({data:{is_valid:true,app_id:"other",user_id:"123",granular_scopes:[{scope:"pages_show_list",target_ids:["456"]}]}});
 expect(await discoverTargetPages("user","123")).toEqual([]);
 vi.mocked(socialGraph).mockResolvedValueOnce({data:{is_valid:true,app_id:"app",user_id:"other"}});
 expect(await discoverTargetPages("user","123")).toEqual([]);
});
it("propagates temporary failures rather than treating them as removed Page access",async()=>{
 vi.mocked(socialGraph).mockRejectedValue(new SocialGraphError("network"));
 await expect(discoverTargetPages("user","123")).rejects.toMatchObject({kind:"network"});
});
