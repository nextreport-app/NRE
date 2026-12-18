import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { oauthAppOrigin } from "@/lib/app-base-url";
import { apiErrorResponse } from "@/lib/api-error";
import {
  namedRoutineSchema,
  saveNamedRoutine,
  completeNamedRoutine,
  undoNamedRoutine,
} from "@/lib/reporting-routines/service";
const id = z.string().min(1).max(100);
const bodySchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("save"),
      routineId: id.optional(),
      creationId: z.string().uuid().optional(),
      input: namedRoutineSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("done"),
      routineId: id,
      cycleToken: id,
      sentOn: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
    })
    .strict(),
  z
    .object({ action: z.literal("undo"), routineId: id, completionId: id })
    .strict(),
]);
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== oauthAppOrigin(request.url))
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Check the routine settings.",
        },
        { status: 400 },
      );
    const { id: clientId } = await params,
      b = parsed.data;
    const result =
      b.action === "save"
        ? await saveNamedRoutine(
            clientId,
            session.user.id,
            b.input,
            b.routineId,
            b.creationId,
          )
        : b.action === "done"
          ? await completeNamedRoutine(
              clientId,
              session.user.id,
              b.routineId,
              b.cycleToken,
              b.sentOn,
            )
          : await undoNamedRoutine(
              clientId,
              session.user.id,
              b.routineId,
              b.completionId,
            );
    return NextResponse.json({
      ok: true,
      ...(b.action === "save" ? {} : result),
    });
  } catch (e) {
    return apiErrorResponse(e, "reporting-routines");
  }
}
