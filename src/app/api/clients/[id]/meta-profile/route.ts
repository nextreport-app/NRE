import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { chooseClientMetaProfile } from "@/lib/shared-meta-profiles";
import { apiErrorResponse } from "@/lib/api-error";
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await params;
    const body = await req.json().catch(() => null);
    if (
      typeof body?.profileId !== "string" ||
      !body.profileId ||
      body.profileId.length > 120
    )
      return NextResponse.json(
        { error: "Choose a saved Facebook profile." },
        { status: 400 },
      );
    await chooseClientMetaProfile(session.user.id, id, body.profileId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, "client:meta-profile");
  }
}
