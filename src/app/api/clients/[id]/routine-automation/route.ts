import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { apiErrorResponse } from "@/lib/api-error";
import { oauthAppOrigin } from "@/lib/app-base-url";
import {
  readAutomationLink,
  saveAutomationLink,
} from "@/lib/reporting-automation/service";
const id = z.string().min(1).max(100);
const schema = z
  .object({
    routineId: id.optional(),
    scheduleId: id.nullable(),
    expectedCycleToken: id,
    expectedVersion: z.string().uuid().nullable(),
  })
  .strict();
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Context) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id: clientId } = await params;
    const raw = new URL(request.url).searchParams.get("routineId");
    if (raw !== null && !id.safeParse(raw).success)
      return NextResponse.json({ error: "Invalid routine" }, { status: 400 });
    return NextResponse.json(
      await readAutomationLink(clientId, session.user.id, raw ?? undefined),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiErrorResponse(e, "routine-automation:read");
  }
}
export async function POST(request: Request, { params }: Context) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== oauthAppOrigin(request.url))
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const b = schema.safeParse(await request.json().catch(() => null));
    if (!b.success)
      return NextResponse.json(
        { error: "Check the automation link settings." },
        { status: 400 },
      );
    const { id: clientId } = await params;
    await saveAutomationLink(clientId, session.user.id, b.data);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return apiErrorResponse(e, "routine-automation:save");
  }
}
