import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { readAgencyOverview } from "@/lib/read-agency-overview";
import { apiErrorResponse } from "@/lib/api-error";
export async function GET() {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(
      await readAgencyOverview(session.user.id),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "agency:overview");
  }
}
