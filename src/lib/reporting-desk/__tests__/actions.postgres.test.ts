/** Explicit disposable localhost database only; never connects to a production database. */
import { isValidElement, type ReactNode } from "react";
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import { prisma } from "../../prisma";
import { completeReportingTask, undoReportingCompletion } from "../actions";
import { recordReportSent } from "../../report-reminders/completion";
import { nextReminderAt } from "../../report-reminders/model";
import { ReportingDesk } from "@/components/reporting-desk";
const url = process.env.REPORTING_DESK_TEST_DATABASE_URL,
  owner = `desk_${randomUUID()}`,
  clientId = `client_${randomUUID()}`;
let created = false;
const now = new Date(),
  due = new Date(now.getTime() - 86400000),
  configuredAt = new Date(now.getTime() - 30 * 86400000);
const routine = {
  enabled: true,
  emailEnabled: false,
  reportPlatform: "META",
  reportType: "WEEKLY",
  cadence: "WEEKLY",
  intervalDays: 7,
  monthDay: 17,
  time: "09:00",
  timezone: "UTC",
  leadDays: 0,
  nextDueAt: due,
  cycleToken: "cycle",
  configuredAt,
};
describe.skipIf(!url)("Reporting Desk on real PostgreSQL", () => {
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
        accountName: "Disposable reporting client",
        reportReminder: { create: routine },
      },
    });
  });
  afterAll(async () => {
    if (created) await prisma.user.delete({ where: { id: owner } });
    await prisma.$disconnect();
  });
  it("completes one cycle across simultaneous requests and restores it once", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () =>
        completeReportingTask(clientId, owner, "cycle", undefined, now),
      ),
    );
    expect(results.some((result) => result.status === "fulfilled")).toBe(true);
    expect(
      await prisma.reportReminderCompletion.count({ where: { clientId } }),
    ).toBe(1);
    const completed = await prisma.reportReminder.findUniqueOrThrow({
      where: { clientId },
    });
    expect(completed.nextDueAt).toEqual(nextReminderAt(routine, now));
    const event = await prisma.reportReminderCompletion.findFirstOrThrow({
      where: { clientId },
    });
    await undoReportingCompletion(clientId, owner, event.id, new Date());
    const restored = await prisma.reportReminder.findUniqueOrThrow({
      where: { clientId },
    });
    expect(restored.nextDueAt).toEqual(due);
    expect(restored.lastCompletedAt).toBeNull();
    expect(restored.cycleToken).not.toBe("cycle");
    expect(
      (await undoReportingCompletion(clientId, owner, event.id, new Date()))
        .alreadyUndone,
    ).toBe(true);
  });
  it("cannot undo a manual mark after a later accepted email in the same day", async () => {
    const event = await completeReportingTask(
      clientId,
      owner,
      "cycle",
      undefined,
      now,
    );
    const report = await prisma.report.create({
      data: {
        clientId,
        status: "COMPLETE",
        platform: "META",
        reportType: "WEEKLY",
        createdAt: new Date(now.getTime() + 1000),
      },
    });
    await prisma.$transaction((tx) =>
      recordReportSent(tx, clientId, new Date(now.getTime() + 2000), {
        source: "EMAIL",
        platform: report.platform,
        reportType: report.reportType,
        reportId: report.id,
        reportCreatedAt: report.createdAt,
      }),
    );
    await expect(
      undoReportingCompletion(clientId, owner, event.completionId!, new Date()),
    ).rejects.toThrow("newer send");
  });
  it("keeps mismatched emails from completing a task and prevents foreign-owner actions", async () => {
    const report = await prisma.report.create({
      data: {
        clientId,
        status: "COMPLETE",
        platform: "GA4",
        reportType: "WEBSITE",
      },
    });
    await prisma.$transaction((tx) =>
      recordReportSent(tx, clientId, now, {
        source: "EMAIL",
        platform: report.platform,
        reportType: report.reportType,
        reportId: report.id,
        reportCreatedAt: report.createdAt,
      }),
    );
    expect(
      (await prisma.reportReminder.findUniqueOrThrow({ where: { clientId } }))
        .cycleToken,
    ).toBe("cycle");
    await expect(
      completeReportingTask(clientId, "other-owner", "cycle", undefined, now),
    ).rejects.toThrow("Not found");
    expect(
      await prisma.reportReminderCompletion.count({ where: { clientId } }),
    ).toBe(0);
  });
  it("executes the owner-scoped queue and matching-report query against the migrated schema", async () => {
    await prisma.report.create({
      data: {
        clientId,
        status: "COMPLETE",
        platform: "META",
        reportType: "WEEKLY",
      },
    });
    expect(await ReportingDesk({ userId: owner, search: {} })).toBeTruthy();
  });
  it.each([['DAY_BREAKDOWN','DAILY'],['DAILY','DAY_BREAKDOWN']] as const)("offers a matching daily report for routine %s and stored type %s", async(routineType,reportType)=>{
    await prisma.reportReminder.update({where:{clientId},data:{reportType:routineType}});
    const report=await prisma.report.create({data:{clientId,status:"COMPLETE",platform:"META",reportType,requiresApproval:false}});
    const tree=await ReportingDesk({userId:owner,search:{}});
    const hrefs:string[]=[];
    const visit=(node:ReactNode):void=>{
      if(Array.isArray(node)){node.forEach(visit);return;}
      if(!isValidElement(node))return;
      const props=node.props as {href?:unknown;children?:ReactNode};
      if(typeof props.href==="string")hrefs.push(props.href);
      visit(props.children);
    };
    visit(tree);
    expect(hrefs.some(href=>href.includes(`/reports/${report.id}/view`))).toBe(true);
  });

});
