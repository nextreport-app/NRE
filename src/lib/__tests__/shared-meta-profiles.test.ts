import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    user: { findUniqueOrThrow: vi.fn(), update: vi.fn() },
    client: { findFirst: vi.fn(), updateMany: vi.fn() },
    clientProviderConnection: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
      updateMany: vi.fn(),
    },
    sharedMetaProfile: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));
import { prisma } from "@/lib/prisma";
import {
  saveSharedMetaProfile,
  chooseClientMetaProfile,
  resolveExplicitMetaProfile,
} from "../shared-meta-profiles";
import {
  resolveClientUser,
  updateResolvedProviderUser,
  clientProviderWriteWhere,
} from "../client-provider-connections";
import { encryptMetaToken, decryptMetaToken } from "../meta-token-storage";
const owner = {
  id: "owner",
  metaAdsEnabled: true,
  metaAccessToken: "default-token",
  metaConnectedUserId: "facebook-a",
};
const data = {
  metaAdsEnabled: true,
  metaAccessToken: "profile-b-token",
  metaConnectedUserId: "facebook-b",
  metaConnectedName: "Person B",
};
const saved = () => ({
  id: "profile-b",
  userId: "owner",
  externalId: "facebook-b",
  credentials: encryptMetaToken(JSON.stringify(data)),
});
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AUTH_SECRET", "saved-meta-profile-test-key-at-least-32-chars");
  vi.mocked(prisma.$transaction).mockImplementation(
    async (fn: unknown) =>
      (fn as (tx: typeof prisma) => unknown)(prisma) as never,
  );
  vi.mocked(prisma.user.findUniqueOrThrow).mockResolvedValue(owner as never);
  vi.mocked(prisma.sharedMetaProfile.upsert).mockResolvedValue({
    id: "profile-b",
  } as never);
  vi.mocked(prisma.client.findFirst).mockResolvedValue({
    id: "client-a",
  } as never);
  vi.mocked(prisma.client.updateMany).mockResolvedValue({ count: 1 });
  vi.mocked(prisma.sharedMetaProfile.findFirst).mockResolvedValue(saved() as never);
  vi.mocked(prisma.sharedMetaProfile.updateMany).mockResolvedValue({
    count: 1,
  });
});
describe("saved Facebook profile registry", () => {
 it("does not duplicate a profile first connected from Client settings when later reconnected from Account",async()=>{vi.mocked(prisma.user.findUniqueOrThrow).mockResolvedValue({...owner,metaConnectedUserId:null} as never);vi.mocked(prisma.sharedMetaProfile.findUnique).mockResolvedValue({id:"profile-b"} as never);expect(await saveSharedMetaProfile("owner",data,true)).toBe("profile-b");expect(prisma.user.update).not.toHaveBeenCalled();});

  it("adds a second profile without replacing the default grant or creating a client", async () => {
    expect(await saveSharedMetaProfile("owner", data)).toBe("profile-b");
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.client.updateMany).not.toHaveBeenCalled();
    const args = vi.mocked(prisma.sharedMetaProfile.upsert).mock.calls[0][0];
    expect(args.where).toEqual({
      userId_externalId: { userId: "owner", externalId: "facebook-b" },
    });
    expect(args.create.credentials).not.toContain("profile-b-token");
    expect(JSON.parse(decryptMetaToken(args.create.credentials))).toEqual(data);
  });
  it("reconnects the same saved identity with its owner-and-Facebook-ID unique key", async () => {
    await saveSharedMetaProfile("owner", data);
    await saveSharedMetaProfile("owner", { ...data, metaAccessToken: "new" });
    expect(prisma.sharedMetaProfile.upsert).toHaveBeenCalledTimes(2);
    expect(
      vi.mocked(prisma.sharedMetaProfile.upsert).mock.calls[1][0].where,
    ).toEqual({
      userId_externalId: { userId: "owner", externalId: "facebook-b" },
    });
  });
  it("refreshes the existing default profile in place", async () => {
    expect(
      await saveSharedMetaProfile("owner", {
        ...data,
        metaConnectedUserId: "facebook-a",
      }),
    ).toBe("default");
    expect(prisma.sharedMetaProfile.upsert).not.toHaveBeenCalled();
    expect(prisma.user.update).toHaveBeenCalledOnce();
  });
  it("does not make a client OAuth login the default for every other client", async () => {
    vi.mocked(prisma.user.findUniqueOrThrow).mockResolvedValue({
      ...owner,
      metaConnectedUserId: null,
    } as never);
    expect(await saveSharedMetaProfile("owner", data, false)).toBe("profile-b");
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
  it("rejects an OAuth result without a Facebook ID before persistence", async () => {
    await expect(
      saveSharedMetaProfile("owner", { metaAccessToken: "token" }),
    ).rejects.toThrow("profile ID");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it("binds a client to a reference and clears its old account and budget cache", async () => {
    await chooseClientMetaProfile("owner", "client-a", "profile-b");
    expect(prisma.sharedMetaProfile.findFirst).toHaveBeenCalledWith({
      where: { id: "profile-b", userId: "owner" },
    });
    const arg = vi.mocked(prisma.clientProviderConnection.upsert).mock
      .calls[0][0];
    expect(arg.create.sharedMetaProfileId).toBe("profile-b");
    expect(JSON.parse(decryptMetaToken(arg.create.credentials))).toEqual({
      metaAdsEnabled: false,
      metaAccessToken: null,
    });
    expect(prisma.client.updateMany).toHaveBeenCalledWith({
      where: { id: "client-a", userId: "owner" },
      data: {
        hasProviderConnections: true,
        metaAdAccountId: null,
        metaAdAccountName: null,
        budgetMonitorSnapshot: null,
      },
    });
  });
  it("preserves the linked ad account when reconnecting the same selected profile", async () => {
    vi.mocked(prisma.clientProviderConnection.findUnique).mockResolvedValue({
      sharedMetaProfileId: "profile-b",
    } as never);
    await chooseClientMetaProfile("owner", "client-a", "profile-b");
    expect(prisma.client.updateMany).not.toHaveBeenCalled();
    expect(prisma.clientProviderConnection.upsert).not.toHaveBeenCalled();
  });
  it("rejects a foreign client before looking up any profiles", async () => {
    vi.mocked(prisma.client.findFirst).mockResolvedValue(null);
    await expect(
      chooseClientMetaProfile("owner", "foreign", "profile-b"),
    ).rejects.toThrow("Not found");
    expect(prisma.sharedMetaProfile.findFirst).not.toHaveBeenCalled();
  });
  it("rejects an unowned profile without touching the client", async () => {
    vi.mocked(prisma.sharedMetaProfile.findFirst).mockResolvedValue(null);
    await expect(
      chooseClientMetaProfile("owner", "client-a", "foreign"),
    ).rejects.toThrow("Not found");
    expect(prisma.client.updateMany).not.toHaveBeenCalled();
  });
  it("rejects a disconnected saved profile", async () => {
    vi.mocked(prisma.sharedMetaProfile.findFirst).mockResolvedValue({
      ...saved(),
      credentials: encryptMetaToken(
        JSON.stringify({
          ...data,
          metaAccessToken: null,
          metaAdsEnabled: false,
        }),
      ),
    } as never);
    await expect(
      chooseClientMetaProfile("owner", "client-a", "profile-b"),
    ).rejects.toThrow("Reconnect");
    expect(prisma.clientProviderConnection.upsert).not.toHaveBeenCalled();
  });
  it("requires explicit ownership for account-level ad-account listing", async () => {
    vi.mocked(prisma.sharedMetaProfile.findFirst).mockResolvedValue(null);
    await expect(
      resolveExplicitMetaProfile(owner, "owner", "foreign"),
    ).rejects.toThrow("Not found");
  });
});
describe("shared credentials in existing client consumers", () => {
  const client = {
    id: "client-a",
    userId: "owner",
    hasProviderConnections: true,
  };
  function row(profile: ReturnType<typeof saved> | null = saved()) {
    return {
      id: "binding",
      clientId: client.id,
      provider: "meta",
      sharedMetaProfileId: "profile-b",
      credentials: encryptMetaToken(
        JSON.stringify({ metaAdsEnabled: false, metaAccessToken: null }),
      ),
      sharedMetaProfile: profile,
    };
  }
  it("resolves the chosen profile for imports, schedules and performance", async () => {
    vi.mocked(prisma.clientProviderConnection.findMany).mockResolvedValue([
      row(),
    ] as never);
    const result = await resolveClientUser(owner, client);
    expect(result.metaAccessToken).toBe(data.metaAccessToken);
    expect(clientProviderWriteWhere(result, "meta")).toMatchObject({
      providerConnections: {
        some: {
          id: "binding",
          sharedMetaProfile: { id: "profile-b", userId: "owner" },
        },
      },
    });
  });
  it.each(["missing", "corrupt", "foreign", "disconnected"])(
    "fails closed for a %s saved grant instead of falling back",
    async (kind) => {
      let profile = saved();
      if (kind === "corrupt") profile = { ...profile, credentials: "broken" };
      if (kind === "foreign") profile = { ...profile, userId: "other" };
      if (kind === "disconnected")
        profile = {
          ...profile,
          credentials: encryptMetaToken(
            JSON.stringify({
              ...data,
              metaAdsEnabled: false,
              metaAccessToken: null,
            }),
          ),
        };
      vi.mocked(prisma.clientProviderConnection.findMany).mockResolvedValue([
        row(kind === "missing" ? null : profile),
      ] as never);
      const result = await resolveClientUser(owner, client);
      expect(result.metaAccessToken).toBeNull();
      expect(result.metaAdsEnabled).toBe(false);
    },
  );
  it("refreshes the exact shared grant with a credential snapshot guard", async () => {
    const binding = row();
    vi.mocked(prisma.clientProviderConnection.findMany).mockResolvedValue([
      binding,
    ] as never);
    const result = await resolveClientUser(owner, client);
    await updateResolvedProviderUser(
      { where: { id: "owner" }, data: { metaAccessToken: "refreshed" } },
      result,
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.clientProviderConnection.updateMany).not.toHaveBeenCalled();
    expect(prisma.sharedMetaProfile.updateMany).toHaveBeenCalledWith({
      where: {
        id: "profile-b",
        userId: "owner",
        credentials: binding.sharedMetaProfile!.credentials,
      },
      data: { credentials: expect.any(String) },
    });
    const args = vi.mocked(prisma.sharedMetaProfile.updateMany).mock
      .calls[0][0];
    expect(
      JSON.parse(decryptMetaToken(args.data.credentials as string))
        .metaAccessToken,
    ).toBe("refreshed");
  });
  it("does not resurrect a grant disconnected during token refresh", async () => {
    vi.mocked(prisma.clientProviderConnection.findMany).mockResolvedValue([
      row(),
    ] as never);
    const result = await resolveClientUser(owner, client);
    vi.mocked(prisma.sharedMetaProfile.updateMany).mockResolvedValue({
      count: 0,
    });
    await expect(
      updateResolvedProviderUser(
        { where: { id: "owner" }, data: { metaAccessToken: "refreshed" } },
        result,
      ),
    ).rejects.toThrow("profile changed");
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
