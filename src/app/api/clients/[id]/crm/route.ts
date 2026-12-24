import { oauthAppOrigin } from "@/lib/app-base-url";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ServiceError } from "@/lib/service-error";
import { apiErrorResponse } from "@/lib/api-error";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import { crmActionSchema } from "@/lib/crm-sync/model";
import {
  connectCrm,
  syncCrm,
  sourceDto,
  refreshCrmFields,
} from "@/lib/crm-sync/service";
import { validateConfigFields } from "@/lib/crm-sync/report";
export const maxDuration = 180;
const headers = { "Cache-Control": "private, no-store" };
function errorResponse(error: unknown) {
  const response = apiErrorResponse(error, "crm-source");
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  try {
    const client = await prisma.client.findFirst({
      where: { id: (await params).id, userId: session.user.id },
      include: { crmSource: true },
    });
    if (!client) throw new ServiceError("Not found", 404);
    return NextResponse.json(
      {
        source: sourceDto(client.crmSource, client),
        currency: client.currency,
        timezone: client.timezone,
      },
      { headers },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id)
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== oauthAppOrigin(req.url))
      throw new ServiceError("Invalid origin", 403);
    if (!req.headers.get("content-type")?.startsWith("application/json"))
      throw new ServiceError("Send CRM settings as JSON.", 415);
    const text = await req.text();
    if (text.length > 100000)
      throw new ServiceError("CRM settings are too large.", 413);
    const parsed = crmActionSchema.safeParse(JSON.parse(text));
    if (!parsed.success)
      throw new ServiceError(
        parsed.error.issues[0]?.message ?? "Check CRM settings.",
      );
    const id = (await params).id,
      value = parsed.data,
      client = await prisma.client.findFirst({
        where: { id, userId: session.user.id },
        include: { crmSource: true },
      });
    if (!client) throw new ServiceError("Not found", 404);
    const limited = await enforceRateLimit(
      `crm-${value.action}`,
      session.user.id,
      value.action === "sync" ? 4 : 12,
      60,
    );
    if (limited) return limited;
    if (value.action === "connect")
      return NextResponse.json(
        {
          source: await connectCrm(
            id,
            session.user.id,
            value.credentials,
            value.version,
          ),
        },
        { headers },
      );
    const source = client.crmSource;
    if (!source || source.version !== value.version)
      throw new ServiceError("The CRM source changed. Reload and retry.", 409);
    if (value.action === "disconnect") {
      const deleted = await prisma.crmSource.deleteMany({
        where: {
          id: source.id,
          version: value.version,
          client: { userId: session.user.id },
        },
      });
      if (!deleted.count)
        throw new ServiceError("The source changed. Reload and retry.", 409);
      return NextResponse.json({ source: null }, { headers });
    }
    if (value.action === "sync")
      return NextResponse.json(
        { source: await syncCrm(id, session.user.id, value.version) },
        { headers },
      );
    if (value.action === "refresh-fields")
      return NextResponse.json(
        { source: await refreshCrmFields(id, session.user.id, value.version) },
        { headers },
      );
    validateConfigFields(
      value.config,
      JSON.parse(source.catalogJson),
      source.provider,
      client.currency,
    );
    const saved = await prisma.crmSource.updateMany({
      where: {
        id: source.id,
        version: value.version,
        client: { userId: session.user.id },
        OR: [{ leaseUntil: null }, { leaseUntil: { lte: new Date() } }],
      },
      data: {
        configJson: JSON.stringify(value.config),
        autoSync: value.config.autoSync,
        version: { increment: 1 },
        snapshotJson: null,
        lastError: null,
        lastSyncedAt: null,
      },
    });
    if (!saved.count)
      throw new ServiceError(
        "Sync/settings changed in another tab. Wait, then reload.",
        409,
      );
    return NextResponse.json(
      {
        source: sourceDto(
          await prisma.crmSource.findUnique({ where: { id: source.id } }),
          client,
        ),
      },
      { headers },
    );
  } catch (e) {
    if (e instanceof SyntaxError)
      return NextResponse.json(
        { error: "Send valid CRM JSON settings." },
        { status: 400, headers },
      );
    return errorResponse(e);
  }
}
