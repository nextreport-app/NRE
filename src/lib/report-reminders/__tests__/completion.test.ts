import { beforeEach, it, expect, vi } from "vitest";
import { recordReportSent } from "../completion";
import type { Prisma } from "@/generated/prisma/client";
const tx = {
  client: { updateMany: vi.fn(), findUnique: vi.fn() },
  reportReminderCompletion: { findUnique: vi.fn(), create: vi.fn() },
  reportReminder: { findUnique: vi.fn(), updateMany: vi.fn() },
};
const now = new Date("2026-11-27T15:00Z");
const reminder = {
  reportPlatform:"META", reportType:"WEEKLY", configuredAt:new Date("2026-11-01T00:00Z"),
  enabled: true,
  cadence: "WEEKLY",
  intervalDays: 7,
  monthDay: 27,
  time: "09:00",
  timezone: "UTC",
  nextDueAt: new Date("2026-11-27T09:00Z"),
  cycleToken: "old",
  lastCompletedAt: null,
};
beforeEach(() => {
  vi.clearAllMocks();
  tx.client.findUnique.mockResolvedValue({lastReportSentAt:null});
  tx.client.updateMany.mockResolvedValue({count:1});
  tx.reportReminder.updateMany.mockResolvedValue({count:1});
  tx.reportReminderCompletion.findUnique.mockResolvedValue(null);
  tx.reportReminderCompletion.create.mockResolvedValue({id:"completion"});
  tx.reportReminder.findUnique.mockResolvedValue(reminder);
});
it("records a successful send and advances the next due date with an optimistic cycle check", async () => {
  await recordReportSent(
    tx as unknown as Prisma.TransactionClient,
    "client",
    now,
  );
  expect(tx.client.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({ data: { lastReportSentAt: now } }),
  );
  expect(tx.reportReminder.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ clientId: "client", cycleToken: "old" }),
      data: expect.objectContaining({
        nextDueAt: new Date("2026-12-04T09:00Z"),
        lastCompletedAt: now,
      }),
    }),
  );
});
it.each([
  null,
  { ...reminder, enabled: false },
  { ...reminder, lastCompletedAt: now },
])(
  "does not advance an absent/paused/already-completed or same-day repeat reminder",
  async (row) => {
    tx.reportReminder.findUnique.mockResolvedValue(row);
    await recordReportSent(
      tx as unknown as Prisma.TransactionClient,
      "client",
      now,
    );
    expect(tx.reportReminder.updateMany).not.toHaveBeenCalled();
  },
);

it.each([false, true])(
  "consumes repeated/old send evidence without advancing the next cycle (%s)",
  async (old) => {
    tx.reportReminder.findUnique.mockResolvedValue({
      ...reminder,
      configuredAt: old
        ? new Date("2026-11-28T00:00Z")
        : new Date("2026-11-01T00:00Z"),
      lastCompletedAt: old ? null : new Date("2026-11-27T14:00Z"),
      nextDueAt: new Date("2026-12-04T09:00Z"),
    });
    await recordReportSent(
      tx as unknown as Prisma.TransactionClient,
      "client",
      now,
      {source:"EMAIL",platform:"META",reportType:"WEEKLY",reportId:"report",reportCreatedAt:new Date("2026-11-27T14:30Z")},
    );
    expect(tx.reportReminder.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { lastCompletedAt: now } }),
    );
  },
);

it("finishes a one-time alarm without scheduling another reminder", async () => {
  tx.reportReminder.findUnique.mockResolvedValue({
    ...reminder,
    cadence: "ONCE",
  });
  await recordReportSent(
    tx as unknown as Prisma.TransactionClient,
    "client",
    now,
  );
  expect(tx.reportReminder.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        enabled: false,
        nextDueAt: reminder.nextDueAt,
        lastCompletedAt: now,
      }),
    }),
  );
});
it("preserves the chosen monthly day after a confirmed send", async () => {
  tx.reportReminder.findUnique.mockResolvedValue({
    ...reminder,
    cadence: "MONTHLY_FIXED",
    monthDay: 1,
  });
  await recordReportSent(
    tx as unknown as Prisma.TransactionClient,
    "client",
    now,
  );
  expect(tx.reportReminder.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        monthDay: 1,
        nextDueAt: new Date("2026-12-01T09:00Z"),
      }),
    }),
  );
});

it("allows completing a newly configured one-time alarm after an earlier send on the same day", async () => {
  tx.reportReminder.findUnique.mockResolvedValue({
    ...reminder,
    cadence: "ONCE",
    configuredAt: new Date("2026-11-27T14:30Z"),
    lastCompletedAt: new Date("2026-11-27T14:00Z"),
    nextDueAt: new Date("2026-12-01T09:00Z"),
  });
  await recordReportSent(
    tx as unknown as Prisma.TransactionClient,
    "client",
    now,
  );
  expect(tx.reportReminder.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ enabled: false, lastCompletedAt: now }),
    }),
  );
});

it.each([{platform:"GA4",reportType:"WEBSITE"},{platform:"META",reportType:"MONTHLY"}])("does not clear a weekly Meta task for an unrelated accepted report: %j",async scope=>{
 await recordReportSent(tx as unknown as Prisma.TransactionClient,"client",now,{source:"EMAIL",reportId:"other",...scope});
 expect(tx.reportReminder.updateMany).not.toHaveBeenCalled();expect(tx.reportReminderCompletion.create).not.toHaveBeenCalled();
});
it("does not clear a new task when an older report is resent",async()=>{
 tx.reportReminder.findUnique.mockResolvedValue({...reminder,lastCompletedAt:new Date("2026-11-26T15:00Z")});
 await recordReportSent(tx as unknown as Prisma.TransactionClient,"client",now,{source:"EMAIL",reportId:"old",platform:"META",reportType:"WEEKLY",reportCreatedAt:new Date("2026-11-25T15:00Z")});
 expect(tx.reportReminder.updateMany).not.toHaveBeenCalled();
});
it("does not create history when a competing completion wins the cycle",async()=>{
 tx.reportReminder.updateMany.mockResolvedValue({count:0});
 expect(await recordReportSent(tx as unknown as Prisma.TransactionClient,"client",now)).toEqual({advanced:false});
 expect(tx.reportReminderCompletion.create).not.toHaveBeenCalled();
});
it("records the original due date and undo snapshot for a successful manual completion",async()=>{
 await recordReportSent(tx as unknown as Prisma.TransactionClient,"client",now,{source:"MANUAL",expectedCycleToken:"old"});
 const event=tx.reportReminderCompletion.create.mock.calls[0][0].data;
 expect(event.dueAt).toEqual(reminder.nextDueAt);expect(event.evidenceKey).toBe("manual:client:old");
 expect(JSON.parse(event.previousJson)).toMatchObject({version:1,nextDueAt:reminder.nextDueAt.toISOString(),lastCompletedAt:null});
});
it("rejects stale task checkboxes",async()=>{
 await expect(recordReportSent(tx as unknown as Prisma.TransactionClient,"client",now,{source:"MANUAL",expectedCycleToken:"stale"})).rejects.toThrow("changed");
 expect(tx.reportReminderCompletion.create).not.toHaveBeenCalled();
});
it("consumes each report’s completion evidence once",async()=>{
 tx.reportReminderCompletion.findUnique.mockResolvedValue({id:"existing"});
 await recordReportSent(tx as unknown as Prisma.TransactionClient,"client",now,{source:"EMAIL",platform:"META",reportType:"WEEKLY",reportId:"report"});
 expect(tx.reportReminder.updateMany).not.toHaveBeenCalled();
});
