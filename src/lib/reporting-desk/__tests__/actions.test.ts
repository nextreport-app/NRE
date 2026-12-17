import { beforeEach, it, expect, vi } from "vitest";
const m = vi.hoisted(() => ({
  client: vi.fn(),
  event: vi.fn(),
  unique: vi.fn(),
  update: vi.fn(),
  eventUpdate: vi.fn(),
  clientUpdate: vi.fn(),
  record: vi.fn(),
}));
vi.mock("../../prisma", () => ({
  prisma: {
    $transaction: (fn: (tx: unknown) => unknown) =>
      fn({
        client: { findFirst: m.client, updateMany: m.clientUpdate },
        reportReminderCompletion: {
          findFirst: m.event,
          findUnique: m.unique,
          update: m.eventUpdate,
        },
        reportReminder: { updateMany: m.update },
      }),
  },
}));
vi.mock("../../report-reminders/completion", () => ({
  recordReportSent: m.record,
}));
import { completeReportingTask, undoReportingCompletion } from "../actions";
const now = new Date("2026-12-17T18:00Z");
const routine = {
  enabled: true,
  cycleToken: "cycle",
  timezone: "America/New_York",
  time: "09:00",
  lastCompletedAt: null,
};
const snapshot = {
  version: 1,
  enabled: true,
  nextDueAt: "2026-12-16T14:00:00.000Z",
  lastCompletedAt: null,
  monthDay: 16,
  clientTimestampChanged: true,
  previousClientLastSentAt: null,
};
beforeEach(() => {
  vi.clearAllMocks();
  m.client.mockResolvedValue({ id: "client", reportReminder: routine });
  m.unique.mockResolvedValue(null);
  m.record.mockResolvedValue({ advanced: true, completionId: "event" });
  m.update.mockResolvedValue({ count: 1 });
  m.event.mockResolvedValue({
    id: "event",
    clientId: "client",
    source: "MANUAL",
    createdAt: now,
    sentAt: now,
    undoneAt: null,
    completedCycleToken: "next",
    previousJson: JSON.stringify(snapshot),
  });
});
it("checks client ownership before accepting a completion or undo", async () => {
  m.client.mockResolvedValue(null);
  await expect(
    completeReportingTask("client", "other", "cycle", undefined, now),
  ).rejects.toThrow("Not found");
  await expect(
    undoReportingCompletion("client", "other", "event", now),
  ).rejects.toThrow("Not found");
  expect(m.record).not.toHaveBeenCalled();
  expect(m.update).not.toHaveBeenCalled();
});
it("accepts an explicit backdated external send in the client timezone", async () => {
  await completeReportingTask("client", "owner", "cycle", "2026-12-15", now);
  expect(m.record).toHaveBeenCalledWith(
    expect.anything(),
    "client",
    new Date("2026-12-15T14:00Z"),
    { source: "MANUAL", expectedCycleToken: "cycle" },
  );
});
it.each(["2026-12-18", "2026-02-30", "2025-01-01"])(
  "rejects invalid, future or stale dates: %s",
  async (day) => {
    await expect(
      completeReportingTask("client", "owner", "cycle", day, now),
    ).rejects.toThrow("actual sent date");
    expect(m.record).not.toHaveBeenCalled();
  },
);
it("rejects a stale browser cycle and paused routines", async () => {
  await expect(
    completeReportingTask("client", "owner", "stale", undefined, now),
  ).rejects.toThrow("changed");
  m.client.mockResolvedValue({
    reportReminder: { ...routine, enabled: false },
  });
  await expect(
    completeReportingTask("client", "owner", "cycle", undefined, now),
  ).rejects.toThrow("active reporting routine");
});
it("makes retrying the same completion idempotent", async () => {
  m.unique.mockResolvedValue({ id: "event", undoneAt: null });
  expect(
    await completeReportingTask("client", "owner", "cycle", undefined, now),
  ).toEqual({ completionId: "event", alreadyCompleted: true });
  expect(m.record).not.toHaveBeenCalled();
});
it("restores the prior due date only while the completed cycle is still current", async () => {
  await undoReportingCompletion("client", "owner", "event", now);
  expect(m.update).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { clientId: "client", cycleToken: "next", lastCompletedAt: now },
      data: expect.objectContaining({
        nextDueAt: new Date(snapshot.nextDueAt),
        lastCompletedAt: null,
        cycleToken: expect.any(String),
      }),
    }),
  );
  expect(m.clientUpdate).toHaveBeenCalledWith({
    where: { id: "client", userId: "owner", lastReportSentAt: now },
    data: { lastReportSentAt: null },
  });
});
it("cannot overwrite a newer send or settings change with Undo", async () => {
  m.update.mockResolvedValue({ count: 0 });
  await expect(
    undoReportingCompletion("client", "owner", "event", now),
  ).rejects.toThrow("newer send");
  expect(m.eventUpdate).not.toHaveBeenCalled();
});
it.each([
  { source: "EMAIL", createdAt: now },
  { source: "MANUAL", createdAt: new Date("2026-12-15T18:00Z") },
])("never undoes real emails or expired manual marks", async (event) => {
  m.event.mockResolvedValue({
    ...event,
    undoneAt: null,
  });
  await expect(
    undoReportingCompletion("client", "owner", "event", now),
  ).rejects.toThrow("24 hours");
  expect(m.update).not.toHaveBeenCalled();
});
it("rejects corrupt undo evidence without mutating the routine", async () => {
  m.event.mockResolvedValue({
    source: "MANUAL",
    createdAt: now,
    undoneAt: null,
    previousJson: "{",
  });
  await expect(
    undoReportingCompletion("client", "owner", "event", now),
  ).rejects.toThrow("safely");
  expect(m.update).not.toHaveBeenCalled();
});
