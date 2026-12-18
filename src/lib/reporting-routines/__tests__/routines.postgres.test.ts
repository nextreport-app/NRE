/** These tests require an explicitly selected disposable localhost DB. No provider calls. */
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import { prisma } from "../../prisma";
import {
  namedRoutineSchema,
  saveNamedRoutine,
  completeNamedRoutine,
  undoNamedRoutine,
  recordNamedRoutineSent,
} from "../service";
import { recordReportSent } from "../../report-reminders/completion";
import { localDate } from "../../report-schedules/calendar";
const url = process.env.REPORTING_DESK_TEST_DATABASE_URL,
  owner = `routines_${randomUUID()}`,
  clientId = `client_${randomUUID()}`;
let created = false;
const now = new Date();
const input = (name = "Monthly review", reportType = "MONTHLY") =>
  namedRoutineSchema.parse({
    name,
    settings: {
      expectedCycleToken: null,
      reportPlatform: "META",
      reportType,
      cadence: "MONTHLY_FIXED",
      monthDay: 15,
      firstDate: localDate(now, "UTC"),
      time: "09:00",
      timezone: "UTC",
      emailEnabled: false,
    },
  });
describe.skipIf(!url)(
  "independent named reporting routines on PostgreSQL",
  () => {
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
          reportReminder: {
            create: {
              cadence: "WEEKLY",
              timezone: "UTC",
              nextDueAt: now,
              cycleToken: "primary",
            },
          },
        },
      });
    });
    afterAll(async () => {
      if (created) await prisma.user.delete({ where: { id: owner } });
      await prisma.$disconnect();
    });
    it("preserves the original routine, isolates additional task cycles, and supports safe Undo", async () => {
      const a = await saveNamedRoutine(clientId, owner, input()),
        b = await saveNamedRoutine(
          clientId,
          owner,
          input("Daily check", "DAY_BREAKDOWN"),
        );
      const results = await Promise.allSettled(
        Array.from({ length: 4 }, () =>
          completeNamedRoutine(
            clientId,
            owner,
            a.id,
            a.cycleToken,
            undefined,
            now,
          ),
        ),
      );
      expect(results.some((r) => r.status === "fulfilled")).toBe(true);
      expect(
        await prisma.reportingRoutineCompletion.count({
          where: { routineId: a.id },
        }),
      ).toBe(1);
      expect(
        (
          await prisma.reportingRoutine.findUniqueOrThrow({
            where: { id: b.id },
          })
        ).cycleToken,
      ).toBe(b.cycleToken);
      expect(
        (await prisma.reportReminder.findUniqueOrThrow({ where: { clientId } }))
          .cycleToken,
      ).toBe("primary");
      const event = await prisma.reportingRoutineCompletion.findFirstOrThrow({
        where: { routineId: a.id },
      });
      await undoNamedRoutine(clientId, owner, a.id, event.id);
      const restored = await prisma.reportingRoutine.findUniqueOrThrow({
        where: { id: a.id },
      });
      expect(restored.nextDueAt).toEqual(a.nextDueAt);
      expect(restored.lastCompletedAt).toBeNull();
      expect(restored.cycleToken).not.toBe(a.cycleToken);
      expect(
        (await undoNamedRoutine(clientId, owner, a.id, event.id)).alreadyUndone,
      ).toBe(true);
    });
    it("rejects foreign access, stale edits, future dates, and invalid calendar days", async () => {
      const a = await saveNamedRoutine(clientId, owner, input());
      await expect(
        saveNamedRoutine(clientId, "foreign", input()),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        completeNamedRoutine(clientId, "foreign", a.id, a.cycleToken),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        saveNamedRoutine(clientId, owner, input(), a.id),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        completeNamedRoutine(
          clientId,
          owner,
          a.id,
          a.cycleToken,
          "2099-01-01",
          now,
        ),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        completeNamedRoutine(
          clientId,
          owner,
          a.id,
          a.cycleToken,
          "2026-02-30",
          now,
        ),
      ).rejects.toMatchObject({ status: 400 });
      expect(
        await prisma.reportingRoutineCompletion.count({
          where: { routineId: a.id },
        }),
      ).toBe(0);
    });
    it("an explicitly selected accepted report completes only its matching routine, once", async () => {
      const a = await saveNamedRoutine(
          clientId,
          owner,
          input("Weekly extra", "WEEKLY"),
        ),
        b = await saveNamedRoutine(
          clientId,
          owner,
          input("Another weekly task", "WEEKLY"),
        );
      const evidence = {
        source: "EMAIL" as const,
        routineId: a.id,
        expectedCycleToken: a.cycleToken,
        platform: "META",
        reportType: "WEEKLY",
        reportId: `report_${randomUUID()}`,
        reportCreatedAt: new Date(now.getTime() + 1000),
      };
      const sentAt = new Date(Date.now() + 2000);
      await prisma.$transaction((tx) =>
        recordReportSent(tx, clientId, sentAt, evidence),
      );
      await prisma.$transaction((tx) =>
        recordReportSent(tx, clientId, sentAt, evidence),
      );
      expect(
        await prisma.reportingRoutineCompletion.count({
          where: { routineId: a.id },
        }),
      ).toBe(1);
      expect(
        (
          await prisma.reportingRoutine.findUniqueOrThrow({
            where: { id: b.id },
          })
        ).cycleToken,
      ).toBe(b.cycleToken);
      expect(
        (await prisma.reportReminder.findUniqueOrThrow({ where: { clientId } }))
          .cycleToken,
      ).toBe("primary");
      const event = await prisma.reportingRoutineCompletion.findFirstOrThrow({
        where: { routineId: a.id },
      });
      await expect(
        undoNamedRoutine(clientId, owner, a.id, event.id),
      ).rejects.toMatchObject({ status: 409 });
    });
    it("does not complete a routine for mismatched formats, paused tasks, or a changed queued cycle", async () => {
      const a = await saveNamedRoutine(clientId, owner, input());
      const e = {
        source: "EMAIL" as const,
        reportId: "report",
        platform: "META",
        reportType: "WEEKLY",
      };
      expect(
        (
          await prisma.$transaction((tx) =>
            recordNamedRoutineSent(
              tx,
              clientId,
              a.id,
              new Date(Date.now() + 1000),
              e,
            ),
          )
        ).advanced,
      ).toBe(false);
      expect(
        (
          await prisma.$transaction((tx) =>
            recordNamedRoutineSent(
              tx,
              clientId,
              a.id,
              new Date(Date.now() + 1000),
              { ...e, reportType: "MONTHLY", expectedCycleToken: "stale" },
            ),
          )
        ).advanced,
      ).toBe(false);
      await prisma.reportingRoutine.update({
        where: { id: a.id },
        data: { enabled: false },
      });
      expect(
        (
          await prisma.$transaction((tx) =>
            recordNamedRoutineSent(
              tx,
              clientId,
              a.id,
              new Date(Date.now() + 1000),
              { ...e, reportType: "MONTHLY" },
            ),
          )
        ).advanced,
      ).toBe(false);
    });
    it("a later accepted same-day send makes a previous manual completion unsafe to undo", async () => {
      const a = await saveNamedRoutine(clientId, owner, input());
      const event = await completeNamedRoutine(
        clientId,
        owner,
        a.id,
        a.cycleToken,
        undefined,
        now,
      );
      await prisma.$transaction((tx) =>
        recordNamedRoutineSent(
          tx,
          clientId,
          a.id,
          new Date(now.getTime() + 60000),
          {
            source: "EMAIL",
            platform: "META",
            reportType: "MONTHLY",
            reportId: "later-report",
            reportCreatedAt: new Date(now.getTime() + 10000),
          },
        ),
      );
      await expect(
        undoNamedRoutine(clientId, owner, a.id, event.completionId!),
      ).rejects.toMatchObject({ status: 409 });
    });
    it("serializes concurrent routine creation at the per-client limit", async () => {
      await prisma.reportingRoutine.createMany({
        data: Array.from({ length: 19 }, (_, i) => ({
          id: randomUUID(),
          clientId,
          name: `Task ${i}`,
          reportPlatform: "META",
          reportType: "WEEKLY",
          cadence: "WEEKLY",
          timezone: "UTC",
          nextDueAt: now,
          cycleToken: randomUUID(),
        })),
      });
      const result = await Promise.allSettled(
        Array.from({ length: 4 }, () =>
          saveNamedRoutine(clientId, owner, input()),
        ),
      );
      expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await prisma.reportingRoutine.count({ where: { clientId } })).toBe(
        20,
      );
    });

    it("recovers a retried creation without duplicating or resetting a routine, and leaves unchanged settings alone", async () => {
      const key = randomUUID(),
        body = input();
      const a = await saveNamedRoutine(clientId, owner, body, undefined, key);
      const retry = await saveNamedRoutine(
        clientId,
        owner,
        body,
        undefined,
        key,
      );
      expect(retry.id).toBe(a.id);
      expect(retry.cycleToken).toBe(a.cycleToken);
      const unchanged = await saveNamedRoutine(
        clientId,
        owner,
        {
          ...body,
          settings: { ...body.settings, expectedCycleToken: a.cycleToken },
        },
        a.id,
      );
      expect(unchanged.cycleToken).toBe(a.cycleToken);
      const completed = await completeNamedRoutine(
        clientId,
        owner,
        a.id,
        a.cycleToken,
        undefined,
        now,
      );
      await expect(
        saveNamedRoutine(clientId, owner, body, undefined, key),
      ).rejects.toMatchObject({ status: 409 });
      expect(await prisma.reportingRoutine.count({ where: { clientId } })).toBe(
        1,
      );
      await expect(
        saveNamedRoutine(
          clientId,
          owner,
          {
            ...body,
            name: "Changed",
            settings: { ...body.settings, expectedCycleToken: a.cycleToken },
          },
          a.id,
        ),
      ).rejects.toMatchObject({ status: 409 });
      expect(completed.completionId).toBeTruthy();
    });
  },
);
