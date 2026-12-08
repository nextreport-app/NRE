import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
import { ServiceError } from "@/lib/service-error";
import { checkClientBudget } from "@/lib/budget-monitor";
import {
  readBudgetSnapshot,
  effectiveBudgetTolerance,
  effectiveSnapshotBudget,
} from "@/lib/budget-monitor-facts";
export const maxDuration = 180;
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("check") }),
  z
    .object({
      action: z.literal("target"),
      monthlyBudget: z.number().finite().positive().max(1e12).nullable(),
    })
    .strict(),
  z
    .object({
      action: z.literal("settings"),
      enabled: z.boolean(),
      emailEnabled: z.boolean(),

      tolerance: z.number().finite().min(0).max(1e12).optional(),
    })
    .strict(),
]);
async function owned(id: string, userId: string) {
  const client = await prisma.client.findUnique({ where: { id } });
  if (!client || client.userId !== userId)
    throw new ServiceError("Not found", 404);
  return client;
}
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params;
    const client = await owned(id, session.user.id);
    const snapshot = readBudgetSnapshot(client.budgetMonitorSnapshot, client),
      budget = effectiveSnapshotBudget(snapshot, client);
    return NextResponse.json(
      {
        asOf: Date.now(),
        enabled: client.budgetMonitorEnabled,
        emailEnabled: client.budgetMonitorEmailEnabled,
        tolerance: effectiveBudgetTolerance({
          ...client,
          monthlyBudget: budget,
        }),
        budget,
        approvedBudget: client.monthlyBudget,
        source: "approved",
        refreshing:
          !!client.budgetMonitorLeaseUntil &&
          client.budgetMonitorLeaseUntil > new Date(),
        currency: client.currency,
        timezone: client.timezone,
        linked: !!client.metaAdAccountId,
        adsManagerUrl:
          client.metaAdAccountId && /^(act_)?\d+$/.test(client.metaAdAccountId)
            ? `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${client.metaAdAccountId.replace(/^act_/, "")}`
            : null,
        snapshot,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "budget:get");
  }
}
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params;
    const client = await owned(id, session.user.id);
    const parsed = input.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ServiceError("Invalid monitoring settings.");
    if (parsed.data.action === "target") {
      if (parsed.data.monthlyBudget !== client.monthlyBudget)
        await prisma.client.update({
          where: { id },
          data: {
            monthlyBudget: parsed.data.monthlyBudget,
            budgetMonitorTolerance: null,
            budgetMonitorSnapshot: null,
            budgetMonitorLastAttemptAt: null,
            budgetMonitorLeaseUntil: null,
            ...(parsed.data.monthlyBudget === null
              ? {
                  budgetMonitorEnabled: false,
                  budgetMonitorEmailEnabled: false,
                }
              : {}),
          },
        });
      return NextResponse.json({ ok: true });
    }
    if (parsed.data.action === "settings") {
      if (parsed.data.enabled && !client.metaAdAccountId)
        throw new ServiceError("Link a Meta account first.");
      if (parsed.data.enabled && !client.monthlyBudget)
        throw new ServiceError(
          "Set the client-approved monthly limit before enabling budget alerts.",
        );
      const target = effectiveSnapshotBudget(
        readBudgetSnapshot(client.budgetMonitorSnapshot, client),
        client,
      );
      if (
        parsed.data.tolerance !== undefined &&
        (!target || parsed.data.tolerance > target)
      )
        throw new ServiceError(
          "Allowed variance must not exceed the approved budget.",
        );
      await prisma.client.update({
        where: { id },
        data: {
          budgetMonitorEnabled: parsed.data.enabled,
          budgetMonitorEmailEnabled: parsed.data.emailEnabled,
          ...(parsed.data.tolerance !== undefined
            ? { budgetMonitorTolerance: parsed.data.tolerance }
            : {}),
        },
      });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json(
      {
        snapshot: await (client.budgetMonitorEnabled
          ? checkClientBudget(id, session.user.id)
          : checkClientBudget(id, session.user.id, new Date(), true)),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "budget:check");
  }
}
