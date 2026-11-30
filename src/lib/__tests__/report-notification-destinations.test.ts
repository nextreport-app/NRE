import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveNotificationDestinations } from "../report-notification-destinations";
import { notifyReportGenerated, type ReportNotificationPayload } from "../report-notifications";
const shared = {slackWebhookUrl:"https://hooks.slack.com/services/shared",automationWebhookUrl:"https://hooks.zapier.com/hooks/shared"};
const privateClient = {reportNotificationsOverride:true,slackWebhookUrl:"https://hooks.slack.com/services/client-a",automationWebhookUrl:"https://hook.make.com/client-a"};
const payload: ReportNotificationPayload = {event:"report.generated",reportId:"report-a",clientName:"Client A",platform:"META",reportType:"WEEKLY",displayName:"Weekly report",shareUrl:"https://app.test/r/sample",healthScore:null,healthBadge:null,generatedAt:"2026-11-30T00:00:00Z"};
afterEach(()=>vi.unstubAllGlobals());
describe("client notification destinations",()=>{
 it("inherits defaults only when the client has not chosen an override",()=>{
  expect(resolveNotificationDestinations(shared,{reportNotificationsOverride:false,slackWebhookUrl:"old"})).toEqual(shared);
 });
 it("keeps separate clients on separate destinations without changing defaults",()=>{
  expect(resolveNotificationDestinations(shared,privateClient)).toEqual({slackWebhookUrl:privateClient.slackWebhookUrl,automationWebhookUrl:privateClient.automationWebhookUrl});
  expect(resolveNotificationDestinations(shared,{reportNotificationsOverride:false})).toEqual(shared);
  expect(shared.slackWebhookUrl).toContain("shared");
 });
 it("treats blank client destinations as off, never a fallback to shared channels",()=>{
  expect(resolveNotificationDestinations(shared,{reportNotificationsOverride:true})).toEqual({slackWebhookUrl:null,automationWebhookUrl:null});
 });
 it("does not notify approval drafts even when client overrides are configured",()=>{
  expect(resolveNotificationDestinations(null,privateClient)).toBeNull();
 });
 it("sends a Slack summary/link and structured automation event only to the effective destinations",async()=>{
  const fetch = vi.fn().mockResolvedValue({ok:true});vi.stubGlobal("fetch",fetch);
  await notifyReportGenerated(resolveNotificationDestinations(shared,privateClient)!,payload);
  expect(fetch.mock.calls.map(([url])=>url)).toEqual([privateClient.slackWebhookUrl,privateClient.automationWebhookUrl]);
  expect(JSON.parse(fetch.mock.calls[0][1].body).text).toContain("Client A");
  expect(fetch.mock.calls[0][1].body).toContain(payload.shareUrl);
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual(payload);
  expect(fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
 });
 it("does not break report completion on webhook rejection",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockRejectedValue(new Error("provider down")));
  const log=vi.spyOn(console,"error").mockImplementation(()=>{}),warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
  await expect(notifyReportGenerated(shared,payload)).resolves.toBeUndefined();log.mockRestore();warn.mockRestore();
 });
});
