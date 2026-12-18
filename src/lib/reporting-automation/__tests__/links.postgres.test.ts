/** Opt-in isolated localhost database. No provider/storage calls. */
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import { prisma } from "../../prisma";
import {
  readAutomationLink,
  saveAutomationLink,
  captureRoutineDelivery,
  recordScheduledDelivery,
} from "../service";
const url = process.env.REPORTING_DESK_TEST_DATABASE_URL,
  owner = `links_${randomUUID()}`,
  clientId = `client_${randomUUID()}`,
  extraId = `extra_${randomUUID()}`,
  scheduleId = `schedule_${randomUUID()}`,
  reportId = `report_${randomUUID()}`;
let created = false;
const timing = {
  reportPlatform: "META",
  reportType: "WEEKLY",
  cadence: "WEEKLY",
  timezone: "UTC",
  nextDueAt: new Date(),
  cycleToken: "cycle",
  configuredAt: new Date(Date.now() - 86400000),
};
const evidence = {
  source: "EMAIL" as const,
  platform: "META",
  reportType: "WEEKLY",
  reportId,
  reportCreatedAt: new Date(Date.now() + 500),
};
describe.skipIf(!url)("explicit routine automation links on PostgreSQL", () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (
      !["localhost", "127.0.0.1"].includes(parsed.hostname) ||
      process.env.DATABASE_URL !== url
    )
      throw Error("Select a disposable localhost database explicitly.");
    await prisma.user.create({
      data: { id: owner, email: `${owner}@example.test` },
    });
    created = true;
  });
  beforeEach(async () => {
    await prisma.client.deleteMany({ where: { userId: owner } });
    await prisma.client.create({
      data: {
        id: clientId,
        userId: owner,
        accountName: "Test client",
        reportReminder: { create: timing },
        reportingRoutines: {
          create: { id: extraId, name: "Additional weekly routine", ...timing },
        },
        reportSchedules: {
          create: {
            id: scheduleId,
            cadence: "WEEKLY",
            settingsJson: JSON.stringify({ reportType: "WEEKLY" }),
            accountId: "test",
            currency: "USD",
            timezone: "UTC",
            enabled: true,
            nextRunAt: new Date(),
          },
        },
        reports: {
          create: {
            id: reportId,
            status: "COMPLETE",
            platform: "META",
            reportType: "WEEKLY",
          },
        },
      },
    });
  });
  afterAll(async () => {
    if (created) await prisma.user.delete({ where: { id: owner } });
    await prisma.$disconnect();
  });
  const link = (routineId?: string) =>
    saveAutomationLink(clientId, owner, {
      routineId,
      scheduleId,
      expectedCycleToken: "cycle",
      expectedVersion: null,
    });
  it("links an automation to one matching owned routine and rejects stale/cross-client/ambiguous associations", async () => {
    await link(extraId);
    const view = await readAutomationLink(clientId, owner, extraId);
    expect(view.current?.scheduleId).toBe(scheduleId);
    expect(view.schedules).toHaveLength(1);
    await expect(
      readAutomationLink(clientId, "foreign", extraId),
    ).rejects.toMatchObject({ status: 404 });
    await expect(link()).rejects.toMatchObject({ status: 409 });
    await expect(link(extraId)).rejects.toMatchObject({ status: 409 });
    const current = view.current!;
    await saveAutomationLink(clientId, owner, {
      routineId: extraId,
      scheduleId,
      expectedCycleToken: "cycle",
      expectedVersion: current.version,
    });
    expect(
      (await readAutomationLink(clientId, owner, extraId)).current?.version,
    ).toBe(current.version);
    await expect(
      saveAutomationLink(clientId, owner, {
        routineId: extraId,
        scheduleId: "foreign",
        expectedCycleToken: "cycle",
        expectedVersion: current.version,
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it("completes only the explicitly linked task once after an accepted send", async () => {
    await link(extraId);
    const frozen = await prisma.$transaction((tx) =>
      captureRoutineDelivery(tx, scheduleId),
    );
    const sentAt = new Date(Date.now() + 1000);
    await prisma.$transaction((tx) =>
      recordScheduledDelivery(
        tx,
        scheduleId,
        clientId,
        sentAt,
        evidence,
        frozen,
      ),
    );
    await prisma.$transaction((tx) =>
      recordScheduledDelivery(
        tx,
        scheduleId,
        clientId,
        sentAt,
        evidence,
        frozen,
      ),
    );
    expect(
      await prisma.reportingRoutineCompletion.count({
        where: { routineId: extraId },
      }),
    ).toBe(1);
    expect(
      await prisma.reportReminderCompletion.count({ where: { clientId } }),
    ).toBe(0);
    expect(
      (await prisma.reportReminder.findUniqueOrThrow({ where: { clientId } }))
        .cycleToken,
    ).toBe("cycle");
  });
  it("an old queued link cannot complete a newly linked routine", async () => {
    await link(extraId);
    const frozen = await prisma.$transaction((tx) =>
        captureRoutineDelivery(tx, scheduleId),
      ),
      view = await readAutomationLink(clientId, owner, extraId);
    await saveAutomationLink(clientId, owner, {
      routineId: extraId,
      scheduleId: null,
      expectedCycleToken: "cycle",
      expectedVersion: view.current!.version,
    });
    await link();
    await prisma.$transaction((tx) =>
      recordScheduledDelivery(
        tx,
        scheduleId,
        clientId,
        new Date(Date.now() + 1000),
        evidence,
        frozen,
      ),
    );
    expect(
      await prisma.reportReminderCompletion.count({ where: { clientId } }),
    ).toBe(0);
    expect(
      await prisma.reportingRoutineCompletion.count({
        where: { routineId: extraId },
      }),
    ).toBe(0);
  });
  it("preserves legacy queued behavior but a new unlinked automation does not clear an arbitrary task", async () => {
    await prisma.$transaction((tx) =>
      recordScheduledDelivery(
        tx,
        scheduleId,
        clientId,
        new Date(Date.now() + 1000),
        evidence,
        null,
      ),
    );
    expect(
      await prisma.reportReminderCompletion.count({ where: { clientId } }),
    ).toBe(0);
    await prisma.$transaction((tx) =>
      recordScheduledDelivery(
        tx,
        scheduleId,
        clientId,
        new Date(Date.now() + 2000),
        evidence,
        undefined,
      ),
    );
    expect(
      await prisma.reportReminderCompletion.count({ where: { clientId } }),
    ).toBe(1);
  });
  it("changed task scope/cycle blocks completion without failing an accepted email transaction", async () => {
    await link(extraId);
    const frozen = await prisma.$transaction((tx) =>
      captureRoutineDelivery(tx, scheduleId),
    );
    await prisma.reportingRoutine.update({
      where: { id: extraId },
      data: { cycleToken: "new-cycle", reportType: "MONTHLY" },
    });
    await expect(
      prisma.$transaction((tx) =>
        recordScheduledDelivery(
          tx,
          scheduleId,
          clientId,
          new Date(Date.now() + 1000),
          evidence,
          frozen,
        ),
      ),
    ).resolves.toMatchObject({ advanced: false });
    expect(
      await prisma.reportingRoutineCompletion.count({
        where: { routineId: extraId },
      }),
    ).toBe(0);
  });
  it("serializes concurrent attempts to bind one automation to two tasks", async () => {
    const result = await Promise.allSettled([link(extraId), link()]);
    expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      await prisma.reportRoutineAutomation.count({ where: { clientId } }),
    ).toBe(1);
  });
});
