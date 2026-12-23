import {expect,it} from "vitest";
import {compassScheduleSchema,nextCompassAt,compassDeliveryKey} from "../schedule-model";
import {buildCompassEmail} from "../briefing-email";
import {answerCompass} from "../model";
import {context} from "./fixture";
it("validates opt-in settings without accepting recipients or extra fields",()=>{
 expect(compassScheduleSchema.safeParse({enabled:true,days:7,time:"12:00",timezone:"America/New_York"}).success).toBe(true);
 for(const value of [{enabled:true,days:14,time:"12:00",timezone:"UTC"},{enabled:true,days:7,time:"25:00",timezone:"UTC"},{enabled:true,days:7,time:"12:00",timezone:"Fake/Zone"},{enabled:true,days:7,time:"12:00",timezone:"UTC",to:"someone@test.com"}])expect(compassScheduleSchema.safeParse(value).success).toBe(false);
});
it("uses local daily times, including DST gaps and folds, never repeats today's send time",()=>{
 expect(nextCompassAt({time:"12:00",timezone:"Asia/Kolkata"},new Date("2026-12-21T06:00Z")).toISOString()).toBe("2026-12-21T06:30:00.000Z");
 expect(nextCompassAt({time:"12:00",timezone:"Asia/Kolkata"},new Date("2026-12-21T06:30Z")).toISOString()).toBe("2026-12-22T06:30:00.000Z");
 expect(nextCompassAt({time:"02:30",timezone:"America/New_York"},new Date("2027-03-14T05:00Z")).toISOString()).toBe("2027-03-14T07:00:00.000Z");
 expect(nextCompassAt({time:"01:30",timezone:"America/New_York"},new Date("2026-11-01T04:00Z")).toISOString()).toBe("2026-11-01T05:30:00.000Z");
 expect(nextCompassAt({time:"01:30",timezone:"America/New_York"},new Date("2026-11-01T05:31Z")).toISOString()).toBe("2026-11-02T06:30:00.000Z");
 expect(compassDeliveryKey("c","2026-12-21")).toBe("compass:c:2026-12-21");
});
it("renders an escaped owner briefing with one main CTA, dates, source limits and pause control",()=>{
 const data=context();data.client.name='<script>alert("bad")</script>';
 const mail=buildCompassEmail(answerCompass(data,"overview"),"owner@test.com","2026-12-21");
 expect(mail.to).toEqual(["owner@test.com"]);expect(mail.html).not.toContain('<script>');expect(mail.html).toContain('&lt;script&gt;');expect(mail.html).toContain('Open Compass');expect(mail.html).toContain('#daily-delivery');expect(mail.text).toContain('2026-12-14');expect(mail.text).toContain('Search Console: missing');expect(mail.text).toContain('not causal');
});

it("includes interpretations and next actions while escaping their content",()=>{
 const answer=answerCompass(context(),"overview");
 answer.findings[0].meaning='<img src=x onerror="bad">';
 const mail=buildCompassEmail(answer,"owner@example.test","2026-12-21");
 expect(mail.text).toContain("What changed:");
 expect(mail.text).toContain("Why it matters:");
 expect(mail.html).toContain("&lt;img src=x");
 expect(mail.html).not.toContain('<img src=x');
 expect(mail.html).toContain("Next actions");
});
