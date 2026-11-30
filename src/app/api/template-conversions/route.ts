import { deliverTemplateSubmission } from "@/lib/template-conversions/notifications";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import {
  SOURCE_LIMIT,
  submitTemplateConversion,
} from "@/lib/template-conversions/service";
export const maxDuration = 120;
export async function GET() {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const requests = await prisma.templateConversionRequest.findMany({
      where: {
        userId: session.user.id,
        status: { notIn: ["UPLOADING", "REMOVED"] },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        originalFileName: true,
        requirements: true,
        status: true,
        customerMessage: true,
        estimatedReadyAt: true,
        mappedTemplateId: true,
        createdAt: true,
        updatedAt: true,
        client: { select: { id: true, accountName: true } },
      },
    });
    const clients = await prisma.client.findMany({
      where: { userId: session.user.id },
      select: { id: true, accountName: true },
      orderBy: { accountName: "asc" },
    });
    return NextResponse.json(
      { requests, clients },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "template-conversions:list");
  }
}
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const limited = await enforceRateLimit(
      "template-conversion-upload",
      session.user.id,
      3,
      60,
    );
    if (limited) return limited;
    if (Number(req.headers.get("content-length") ?? 0) > SOURCE_LIMIT + 20000)
      return NextResponse.json(
        { error: "Keep the file under 4 MB." },
        { status: 413 },
      );
    const form = await req.formData(),
      file = form.get("file"),
      name = String(form.get("name") ?? "").trim(),
      requirements = String(form.get("requirements") ?? "").trim(),
      clientId = String(form.get("clientId") ?? "") || null;
    if (
      !(file instanceof File) ||
      !file.name.toLowerCase().endsWith(".pptx") ||
      file.size > SOURCE_LIMIT ||
      !name ||
      name.length > 80 ||
      requirements.length > 4000
    )
      return NextResponse.json(
        { error: "Add a name and upload a .pptx under 4 MB." },
        { status: 400 },
      );
    const id = await submitTemplateConversion(session.user.id, {
      name,
      clientId,
      requirements,
      fileName: file.name.slice(0, 200),
      bytes: Buffer.from(await file.arrayBuffer()),
    });
    const notifications = await deliverTemplateSubmission(id);
    return NextResponse.json({ id, notifications }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error, "template-conversions:submit");
  }
}
