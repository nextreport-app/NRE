import { expect, it } from "vitest";
import { buildScheduleNotice, NO_META_DELIVERY } from "../notice-email";

const run = {
  clientName: "Demo & <Meta>\r\nTest",
  clientId: "demo/one",
  dueAt: new Date("2026-11-30T20:00:00Z"),
  settingsJson: JSON.stringify({ settings: {
    cadence: "MONTHLY", monthDay: 1, time: "01:30",
    timezone: "Asia/Kolkata", recipients: ["client@example.com"],
  } }),
  ready: false,
  error: NO_META_DELIVERY,
};

it.each([true, false])("renders a safe owner notification, ready=%s", ready => {
  const { subject, html, text } = buildScheduleNotice({ ...run, ready });
  expect(subject).not.toMatch(/[\r\n]/);
  expect(subject).toContain(ready ? "Ready for review" : "Needs attention");
  expect(html).toContain("Demo &amp; &lt;Meta&gt;");
  expect(html).toContain('alt="NextReport"');
  expect(html).not.toContain("<pre");
  for (const body of [html, text]) {
    expect(body).toMatch(/1\D+30 Nov 2026/);
    expect(body).toContain(ready ? "Review draft" : "Review schedule");
    expect(body).toContain("https://nextreport.net/clients/demo%2Fone/schedules");
    expect(body).toContain("No report has been sent");
    expect(body.includes("Meta returned")).toBe(!ready);
    expect(body).not.toContain("client@example.com");
  }
});

it("keeps failed settings and technical errors out of the inbox", () => {
  const result = buildScheduleNotice({ ...run, error: "<secret>", settingsJson: "invalid" });
  expect(result.html).toContain("Review schedule");
  expect(JSON.stringify(result)).not.toMatch(/secret|Invalid Date|Meta returned/);
});
