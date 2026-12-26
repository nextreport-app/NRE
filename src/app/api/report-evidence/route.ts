import { z } from "zod";
import { NextResponse } from "next/server";
import { oauthAppOrigin } from "@/lib/app-base-url";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
import { requireActiveSubscription } from "@/lib/subscription-guard";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import { prepareEvidence } from "@/lib/performance-reports/evidence-store";
import {
  evidenceInput,
  evidenceNote,
} from "@/lib/performance-reports/evidence";

const priv = { headers: { "Cache-Control": "private, no-store" } };
const id = z.string().min(1).max(150);
const request = z
  .object({
    clientId: id,
    input: evidenceInput,
    recommendation: evidenceNote.shape.recommendation,
    dueDate: z.iso.date().nullable(),
    reviewedId: z.string().length(64).optional(),
  })
  .strict();
export async function GET() {
  const userId = (await auth())?.user?.id;
  if (!userId) return new Response(null, { status: 401 });
  const clients = await prisma.client.findMany({
    where: { userId },
    select: { id: true, accountName: true },
    orderBy: { accountName: "asc" },
  });
  return NextResponse.json({ clients }, priv);
}
export async function POST(req: Request) {
  const userId = (await auth())?.user?.id;
  if (!userId) return new Response(null, { status: 401 });
  if (req.headers.get("origin") !== oauthAppOrigin(req.url))
    return new Response(null, { status: 403 });
  try {
    const guard = await requireActiveSubscription(userId);
    if (guard) return guard;
    const limit = await enforceRateLimit(
      "review-report-evidence",
      userId,
      40,
      60,
    );
    if (limit) return limit;
    const payload = await req.json().catch(() => null);
    const remove = z
      .object({ remove: z.string().length(64), clientId: id })
      .strict()
      .safeParse(payload);
    if (remove.success) {
      const result = await prisma.clientReportEvidence.deleteMany({
        where: {
          id: remove.data.remove,
          clientId: remove.data.clientId,
          client: { userId },
        },
      });
      return new Response(null, { status: result.count ? 204 : 404 });
    }
    const parsed = request.safeParse(payload);
    if (!parsed.success)
      return NextResponse.json(
        { error: "Check the client, dates and plain-text note." },
        { status: 400 },
      );
    const { clientId, input, recommendation, dueDate, reviewedId } =
      parsed.data;
    const row = await prepareEvidence(
      userId,
      clientId,
      input,
      recommendation,
      dueDate,
    );
    if (!reviewedId)
      return NextResponse.json(
        { id: row.id, note: JSON.parse(row.sectionJson) },
        priv,
      );
    if (reviewedId !== row.id)
      return NextResponse.json(
        { error: "This selection changed. Preview it again." },
        { status: 409 },
      );
    await prisma.clientReportEvidence.upsert({
      where: { id: row.id },
      create: row,
      update: {},
    });
    return NextResponse.json(
      { saved: true, month: row.endIso.slice(0, 7) },
      priv,
    );
  } catch (e) {
    return apiErrorResponse(e, "report-evidence");
  }
}
