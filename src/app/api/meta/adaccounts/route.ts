import { resolveExplicitMetaProfile } from "@/lib/shared-meta-profiles";
import {
  resolveClientUserById,
  updateResolvedProviderUser,
  sharedMetaProfileId,
  clientProviderIsScoped,
} from "@/lib/client-provider-connections";
import {
  decryptMetaToken,
  encryptMetaToken,
  isEncryptedMetaToken,
} from "@/lib/meta-token-storage";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { apiErrorResponse } from "@/lib/api-error";
import {
  ensureFreshMetaAccessToken,
  fetchMetaAdAccounts,
} from "@/lib/meta-api";

/**
 * Lists Meta ad accounts the connected user can read — read-only Marketing
 * API call used to verify ads_read access (App Review + account settings).
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const query = new URL(req.url).searchParams;
    const profileId = query.get("profileId");
    if (
      profileId &&
      query.get("clientId") &&
      !(await prisma.client.findFirst({
        where: { id: query.get("clientId")!, userId: session.user.id },
        select: { id: true },
      }))
    )
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    const user = await resolveExplicitMetaProfile(
      await resolveClientUserById(
        await prisma.user.findUnique({
          where: { id: session.user.id },
          select: {
            metaAdsEnabled: true,
            metaAccessToken: true,
            metaTokenExpiresAt: true,
            metaConnectedName: true,
            metaConnectedUserId: true,
          },
        }),
        session.user.id,
        profileId ? null : query.get("clientId"),
      ),
      session.user.id,
      profileId,
    );

    if (!user?.metaAdsEnabled || !user.metaAccessToken) {
      return NextResponse.json(
        { error: "Meta Ads not connected" },
        { status: 400 },
      );
    }

    const fresh = await ensureFreshMetaAccessToken({
      accessToken: decryptMetaToken(user.metaAccessToken),
      tokenExpiresAt: user.metaTokenExpiresAt,
    });

    if (fresh.refreshed || !isEncryptedMetaToken(user.metaAccessToken)) {
      await updateResolvedProviderUser(
        {
          where: { id: session.user.id },
          data: {
            metaAccessToken: encryptMetaToken(fresh.accessToken),
            metaTokenExpiresAt: fresh.tokenExpiresAt,
          },
        },
        user,
      );
    }

    const accounts = await fetchMetaAdAccounts(fresh.accessToken);

    return NextResponse.json({
      metaProfileId:
        profileId ??
        sharedMetaProfileId(user) ??
        (clientProviderIsScoped(user, "meta") ? "client" : "default"),
      connectedAs: user.metaConnectedName,
      connectedUserId: user.metaConnectedUserId,
      accounts: accounts.map((a) => ({
        id: a.id,
        name: a.name,
        accountId: a.account_id,
        accountStatus: a.account_status,
        currency: a.currency,
        timezone: a.timezone_name,
      })),
    });
  } catch (err) {
    return apiErrorResponse(err, "meta:adaccounts");
  }
}
