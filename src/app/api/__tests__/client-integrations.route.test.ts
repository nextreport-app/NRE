import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({auth:vi.fn(),find:vi.fn(),update:vi.fn()}));
vi.mock("@/lib/auth",()=>({auth:m.auth}));
vi.mock("@/lib/prisma",()=>({prisma:{client:{findFirst:m.find,updateMany:m.update}}}));
import{PATCH}from"../clients/[id]/integrations/route";
const call=(body:unknown)=>PATCH(new Request("https://app.test/api/clients/a/integrations",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),{params:Promise.resolve({id:"a"})});
beforeEach(()=>{vi.clearAllMocks();m.auth.mockResolvedValue({user:{id:"owner"}});m.find.mockResolvedValue({id:"a"});m.update.mockResolvedValue({count:1});});
it("requires login and ownership before saving destinations",async()=>{
 m.auth.mockResolvedValue(null);expect((await call({})).status).toBe(401);expect(m.find).not.toHaveBeenCalled();
 m.auth.mockResolvedValue({user:{id:"other"}});m.find.mockResolvedValue(null);expect((await call({useCustom:true})).status).toBe(404);expect(m.update).not.toHaveBeenCalled();
});
it("updates only the owned client, not account defaults",async()=>{
 expect((await call({useCustom:true,slackWebhookUrl:"https://hooks.slack.com/services/a",automationWebhookUrl:"https://hook.make.com/a"})).status).toBe(200);
 expect(m.update).toHaveBeenCalledWith({where:{id:"a",userId:"owner"},data:{reportNotificationsOverride:true,slackWebhookUrl:"https://hooks.slack.com/services/a",automationWebhookUrl:"https://hook.make.com/a"}});
});
it("supports explicit off and returning to defaults without retaining old override secrets",async()=>{
 expect((await call({useCustom:true,slackWebhookUrl:null,automationWebhookUrl:null})).status).toBe(200);
 expect(m.update.mock.calls[0][0].data).toEqual({reportNotificationsOverride:true,slackWebhookUrl:null,automationWebhookUrl:null});
 await call({useCustom:false});expect(m.update.mock.calls[1][0].data).toEqual({reportNotificationsOverride:false,slackWebhookUrl:null,automationWebhookUrl:null});
});
it("rejects non-Slack and non-HTTPS destinations",async()=>{
 expect((await call({useCustom:true,slackWebhookUrl:"https://example.test/hook"})).status).toBe(400);
 expect((await call({useCustom:true,automationWebhookUrl:"http://example.test/hook"})).status).toBe(400);expect(m.update).not.toHaveBeenCalled();
});
it("fails closed when ownership changes during a save",async()=>{
 m.update.mockResolvedValue({count:0});expect((await call({useCustom:false})).status).toBe(404);
});
