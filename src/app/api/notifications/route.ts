import { coachNotifications } from "@/lib/social/coach-capture";
import { investigationReminders } from "@/lib/investigations/reminders";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
import { overviewRow } from "@/lib/agency-overview";
import {
  monitoringNotifications,
  reportActionStatuses,
  reportNotification,
  sortNotifications,
} from "@/lib/header-notifications";
export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const raw = new URL(request.url).searchParams.get("limit") ?? "20";
  const limit = Number(raw);
  if (
    !/^\d+$/.test(raw) ||
    !Number.isInteger(limit) ||
    limit < 20 ||
    limit > 2000
  )
    return NextResponse.json(
      { error: "Choose a valid notification limit." },
      { status: 400 },
    );
  try {
    const scope = {
      schedule: { client: { userId: session.user.id } },
      status: { in: reportActionStatuses },
    };
    const loadRuns = (statuses: string[]) =>
      prisma.scheduledReportRun.findMany({
        where: { ...scope, status: { in: statuses } },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: limit,
        select: {
          id: true,
          status: true,
          updatedAt: true,
          schedule: {
            select: { client: { select: { id: true, accountName: true } } },
          },
        },
      });
    const [clients, warningRuns, actionRuns, reportCount, investigations, coach] = await Promise.all([
      prisma.client.findMany({
        where: {
          userId: session.user.id,
          OR: [
            { performanceMonitorEnabled: true },
            { budgetMonitorEnabled: true },
          ],
        },
        select: {
          id: true,
          accountName: true,
          currency: true,
          timezone: true,
          monthlyBudget: true,
          metaAdAccountId: true,
          budgetMonitorEnabled: true,
          budgetMonitorTolerance: true,
          budgetMonitorSnapshot: true,
          performanceMonitorEnabled: true,
          performanceMonitorEmailEnabled: true,
          performanceMonitorSnapshot: true,
          performanceWindowDays: true,
          performanceCustomStart: true,
          performanceCustomEnd: true,
          performanceTargetRules: true,
        },
      }),
      loadRuns(["FAILED", "REVIEW"]),
      loadRuns(["READY", "APPROVED"]),
      prisma.scheduledReportRun.count({ where: scope }),
      prisma.performanceInvestigation.findMany({
        where: { userId: session.user.id, client: {userId: session.user.id}, status: "observing" },
        select: { id: true, sourceKey: true, baselineJson: true, client: {select: {id: true, accountName: true, metaAdAccountId: true}} },
      }),
      coachNotifications(session.user.id, new Date()),
    ]);
    const now = new Date(),
      rows = clients.map((c) => overviewRow(c, now)),
      alerts = monitoringNotifications(rows),
      reminders = investigationReminders(investigations, now);
    return NextResponse.json(
      {
        items: sortNotifications([
          ...alerts,
          ...coach,
          ...reminders,
          ...warningRuns.map(reportNotification),
          ...actionRuns.map(reportNotification),
        ]).slice(0, limit),
        total: alerts.length + reportCount + reminders.length + coach.length,
        staleAccounts: rows.filter((r) => r.unavailable).length,
        asOf: now.toISOString(),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "notifications");
  }
}
