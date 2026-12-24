import { oauthAppOrigin } from "@/lib/app-base-url";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ServiceError } from "@/lib/service-error";
import { apiErrorResponse } from "@/lib/api-error";
import {
  resolveClientUser,
  updateResolvedProviderUser,
} from "@/lib/client-provider-connections";
import { decryptMetaToken, encryptMetaToken } from "@/lib/meta-token-storage";
import { ensureFreshMetaAccessToken } from "@/lib/meta-api";
import { enforceRateLimit } from "@/lib/usage-rate-limit";
import { getSubscriptionStatus } from "@/lib/subscription";
import {
  inputSchema,
  validateLeadRange,
  leadCsv,
} from "@/lib/meta-leads/model";
import { MissingLeadPermissionsError } from "@/lib/meta-leads/access";
import { leadsEnabled } from "@/lib/meta-leads/config";
import {
  requireLeadPermissions,
  leadCampaigns,
  leadScope,
  leadForms,
  leadSource,
  leadPage,
  exportLeads,
} from "@/lib/meta-leads/graph";
export const maxDuration = 180;
const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  Pragma: "no-cache",
  "X-Content-Type-Options": "nosniff",
};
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
      select: { id: true },
    });
    if (!client) throw new ServiceError("Not found", 404);
    return NextResponse.json({ enabled: leadsEnabled() }, { headers });
  } catch (e) {
    const response = apiErrorResponse(e, "meta-leads:status");
    Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
    return response;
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
      throw new ServiceError("Send JSON lead filters.", 415);
    const body = inputSchema.safeParse(await req.json().catch(() => null));
    if (!body.success)
      throw new ServiceError("Choose a valid campaign, form and date range.");
    const value = body.data,
      client = await prisma.client.findFirst({
        where: { id: (await params).id, userId: session.user.id },
        include: { user: true },
      });
    if (!client) throw new ServiceError("Not found", 404);
    if (client.metaAdAccountId?.replace(/^act_/, "") !== value.accountId)
      throw new ServiceError(
        "The linked Meta account changed. Reload the dashboard.",
        409,
      );
    if (!leadsEnabled())
      throw new ServiceError(
        "Instant Form lead downloads are awaiting configuration and Meta approval.",
        503,
      );
    const limited = await enforceRateLimit(
      value.action === "export" ? "meta-leads-export" : "meta-leads-browse",
      session.user.id,
      value.action === "export" ? 5 : 20,
      60,
    );
    if (limited) {
      Object.entries(headers).forEach(([k, v]) => limited.headers.set(k, v));
      return limited;
    }
    const owner = await resolveClientUser(client.user, client);
    if (!owner.emailVerified || getSubscriptionStatus(owner).isBlocked)
      throw new ServiceError("A verified active account is required.", 403);
    if (!owner.metaAdsEnabled || !owner.metaAccessToken)
      throw new ServiceError(
        "Connect Meta with lead access in this client’s settings.",
        403,
      );
    if ("range" in value)
      try {
        validateLeadRange(value.range);
      } catch (e) {
        throw new ServiceError(
          e instanceof Error ? e.message : "Choose valid dates.",
        );
      }
    const token = await ensureFreshMetaAccessToken({
      accessToken: decryptMetaToken(owner.metaAccessToken),
      tokenExpiresAt: owner.metaTokenExpiresAt,
    });
    if (token.refreshed)
      await updateResolvedProviderUser(
        {
          where: { id: session.user.id },
          data: {
            metaAccessToken: encryptMetaToken(token.accessToken),
            metaTokenExpiresAt: token.tokenExpiresAt,
          },
        },
        owner,
      );
    const deadline = Date.now() + 110000;
    await requireLeadPermissions(token.accessToken, deadline);
    if (value.action === "campaigns")
      return NextResponse.json(
        {
          campaigns: await leadCampaigns(
            value.accountId,
            token.accessToken,
            deadline,
          ),
        },
        { headers },
      );
    const scope = await leadScope(
      value.accountId,
      value.campaignId,
      token.accessToken,
      deadline,
    );
    if (value.action === "forms")
      return NextResponse.json(
        { forms: await leadForms(scope, deadline) },
        { headers },
      );
    const source = await leadSource(
      scope,
      value.pageId,
      value.formId,
      deadline,
    );
    if (value.action === "leads") {
      const data = await leadPage(
          scope,
          value.formId,
          source.token,
          value.range,
          deadline,
          value.after,
        ),
        json = JSON.stringify(data);
      if (new TextEncoder().encode(json).length > 4 * 1024 * 1024)
        throw new ServiceError(
          "Lead answers are too large to display. Narrow the request or use Meta’s lead tools.",
          422,
        );
      return new NextResponse(json, {
        headers: { ...headers, "Content-Type": "application/json" },
      });
    }
    if (value.after)
      throw new ServiceError(
        "Exports start at the first page for the selected range.",
      );
    const leads = await exportLeads(
        scope,
        value.formId,
        source.token,
        value.range,
        deadline,
      ),
      csv = leadCsv(leads, value.range);
    if (new TextEncoder().encode(csv).length > 10 * 1024 * 1024)
      throw new ServiceError(
        "The export exceeds 10 MB. Narrow the date range; no partial file was downloaded.",
        422,
      );
    return new NextResponse("\uFEFF" + csv, {
      headers: {
        ...headers,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="nextreport-leads-${value.campaignId}-${value.range.start}-${value.range.end}.csv"`,
        "X-Lead-Count": String(leads.length),
      },
    });
  } catch (e) {
    const response =
      e instanceof MissingLeadPermissionsError
        ? NextResponse.json(
            {
              error: e.message,
              code: e.code,
              missingPermissions: e.missingPermissions,
            },
            { status: 403, headers },
          )
        : apiErrorResponse(e, "meta-leads:request");
    Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
    return response;
  }
}
