import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ReportReminderSettings } from "../report-reminder-settings";
import { ReportReminderDashboard } from "../report-reminder-dashboard";
import { reminderView } from "@/lib/report-reminders/model";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const now = "2026-12-02T12:00:00Z";
const reminder = (nextDueAt: string, enabled = true) => reminderView({ cadence: "WEEKLY", intervalDays: 7, monthDay: 2, time: "20:00", timezone: "America/Chicago", leadDays: 2, emailEnabled: true, enabled, nextDueAt });
const render = (nextDueAt: string, enabled = true) => renderToStaticMarkup(<ReportReminderDashboard now={now} items={[{ id: "client", accountName: "Example client", reminder: reminder(nextDueAt, enabled) }]} />);
it("hides the top panel when the sent cycle has advanced beyond the reminder window", () => {
  expect(render("2026-12-09T02:00:00Z")).toBe("");
});
it("hides paused and absent reminders", () => {
  expect(render("2026-12-02T02:00:00Z", false)).toBe("");
  expect(renderToStaticMarkup(<ReportReminderDashboard now={now} items={[]} />)).toBe("");
});
it.each(["2026-12-01T02:00:00Z", "2026-12-03T02:00:00Z", "2026-12-05T02:00:00Z"])("keeps overdue, today and approaching reminders actionable: %s", due => {
  const html = render(due);
  expect(html).toContain("Example client");
  expect(html).toContain("Mark as sent");
  expect(html).toContain("/clients/client/reminders");
});

it("labels a configured cycle as the next reminder, retaining the first-reminder wording for new setups", () => {
  const props = { clientId: "client", timezone: "America/Chicago", lastSentAt: now, now };
  const existing = renderToStaticMarkup(<ReportReminderSettings {...props} initial={reminder("2026-12-09T02:00:00Z")} />);
  expect(existing).toContain("Next reminder on");
  expect(existing).not.toContain("First reminder on");
  const fresh = renderToStaticMarkup(<ReportReminderSettings {...props} initial={null} />);
  expect(fresh).toContain("First reminder on");
});
