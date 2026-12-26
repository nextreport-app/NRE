import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { apiErrorResponse } from "@/lib/api-error";
import { readWebsiteOverview } from "@/lib/website-dashboard/overview";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const requested = new URL(req.url).searchParams.get("clientId");
    const overview = await readWebsiteOverview(session.user.id, requested);
    if (!overview)
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(overview, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error, "website:overview");
  }
}
