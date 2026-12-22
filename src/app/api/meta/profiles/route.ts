import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { metaProfileValues } from "@/lib/shared-meta-profiles";
import { encryptMetaToken } from "@/lib/meta-token-storage";
import { apiErrorResponse } from "@/lib/api-error";
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const userId = session.user.id,
      clientId = new URL(req.url).searchParams.get("clientId");
    if (
      clientId &&
      !(await prisma.client.findFirst({
        where: { id: clientId, userId },
        select: { id: true },
      }))
    )
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    const owner = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        metaConnectedName: true,
        metaConnectedUserId: true,
        metaAdsEnabled: true,
        metaAccessToken: true,
      },
    });
    const saved = await prisma.sharedMetaProfile.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
    });
    const profiles: Array<{
      id: string;
      name: string;
      connected: boolean;
      isDefault: boolean;
      facebookId?: string;
    }> = [];
    if (owner.metaConnectedUserId)
      profiles.push({
        id: "default",
        facebookId: owner.metaConnectedUserId,
        name: owner.metaConnectedName ?? "Default Facebook profile",
        connected: !!owner.metaAdsEnabled && !!owner.metaAccessToken,
        isDefault: true,
      });
    for (const profile of saved) {
      const values = metaProfileValues(profile.credentials);
      profiles.push({
        id: profile.id,
        facebookId: profile.externalId,
        name:
          typeof values.metaConnectedName === "string"
            ? values.metaConnectedName
            : `Facebook profile ${profile.externalId}`,
        connected: !!values.metaAdsEnabled && !!values.metaAccessToken,
        isDefault: false,
      });
    }
    let selectedId: string | null = owner.metaConnectedUserId
      ? "default"
      : null;
    if (clientId) {
      const scoped = await prisma.clientProviderConnection.findUnique({
        where: { clientId_provider: { clientId, provider: "meta" } },
      });
      if (scoped?.sharedMetaProfileId) {
        selectedId = scoped.sharedMetaProfileId;
        if (!profiles.some((p) => p.id === selectedId))
          profiles.push({
            id: selectedId,
            name: "Unavailable Facebook profile",
            connected: false,
            isDefault: false,
          });
      } else if (scoped) {
        const values = metaProfileValues(scoped.credentials);
        selectedId = "client";
        profiles.push({
          id: "client",
          name: `${String(values.metaConnectedName ?? "Facebook profile")} · client connection`,
          connected: !!values.metaAdsEnabled && !!values.metaAccessToken,
          isDefault: false,
        });
      }
    }
    return NextResponse.json(
      { profiles, selectedId },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiErrorResponse(error, "meta:profiles");
  }
}
export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await req.json().catch(() => null);
    if (typeof body?.profileId !== "string")
      return NextResponse.json({ error: "Choose a profile." }, { status: 400 });
    const userId = session.user.id;
    if (body.profileId === "default")
      await prisma.user.update({
        where: { id: userId },
        data: {
          metaAdsEnabled: false,
          metaAccessToken: null,
          metaTokenExpiresAt: null,
        },
      });
    else {
      const profile = await prisma.sharedMetaProfile.findFirst({
        where: { id: body.profileId, userId },
      });
      if (!profile)
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      const values = metaProfileValues(profile.credentials);
      const changed = await prisma.sharedMetaProfile.updateMany({
        where: { id: profile.id, userId, credentials: profile.credentials },
        data: {
          credentials: encryptMetaToken(
            JSON.stringify({
              ...values,
              metaAdsEnabled: false,
              metaAccessToken: null,
              metaTokenExpiresAt: null,
            }),
          ),
        },
      });
      if (!changed.count)
        return NextResponse.json(
          { error: "This profile changed. Reload it." },
          { status: 409 },
        );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error, "meta:profiles:disconnect");
  }
}
