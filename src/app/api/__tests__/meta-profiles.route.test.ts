import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUniqueOrThrow: vi.fn(), update: vi.fn() },
    client: { findFirst: vi.fn() },
    clientProviderConnection: { findUnique: vi.fn() },
    sharedMetaProfile: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { encryptMetaToken, decryptMetaToken } from "@/lib/meta-token-storage";
import { GET, DELETE } from "../meta/profiles/route";
const req = (method = "GET", profileId = "saved-b", clientId = "") =>
  new Request(
    `https://app.test/api/meta/profiles${clientId ? `?clientId=${clientId}` : ""}`,
    {
      method,
      ...(method === "DELETE" ? { body: JSON.stringify({ profileId }) } : {}),
    },
  );
const values = {
  metaConnectedUserId: "fb-b",
  metaConnectedName: "Person B",
  metaAdsEnabled: true,
  metaAccessToken: "private-b",
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AUTH_SECRET", "meta-profiles-route-test-key-at-least-32-chars");
  vi.mocked(auth).mockResolvedValue({ user: { id: "owner" } } as never);
  vi.mocked(prisma.user.findUniqueOrThrow).mockResolvedValue({
    metaConnectedUserId: "fb-a",
    metaConnectedName: "Person A",
    metaAdsEnabled: true,
    metaAccessToken: "private-a",
  } as never);
  const profile = {
    id: "saved-b",
    userId: "owner",
    externalId: "fb-b",
    credentials: encryptMetaToken(JSON.stringify(values)),
  };
  vi.mocked(prisma.sharedMetaProfile.findMany).mockResolvedValue([
    profile,
  ] as never);
  vi.mocked(prisma.sharedMetaProfile.findFirst).mockResolvedValue(
    profile as never,
  );
  vi.mocked(prisma.client.findFirst).mockResolvedValue({
    id: "client-a",
  } as never);
  vi.mocked(prisma.sharedMetaProfile.updateMany).mockResolvedValue({
    count: 1,
  });
});
it("returns safe metadata for both profiles, never credentials", async () => {
  const res = await GET(req());
  const text = await res.text();
  expect(res.headers.get("cache-control")).toContain("no-store");
  expect(JSON.parse(text)).toEqual({
    selectedId: "default",
    profiles: [
      { id: "default", name: "Person A", connected: true, isDefault: true, facebookId:"fb-a" },
      { id: "saved-b", name: "Person B", connected: true, isDefault: false, facebookId:"fb-b" },
    ],
  });
  expect(text).not.toContain("private");
  expect(text).not.toContain("credentials");
  expect(prisma.sharedMetaProfile.findMany).toHaveBeenCalledWith({
    where: { userId: "owner" },
    orderBy: { createdAt: "asc" },
  });
});
it("returns the client's saved selection", async () => {
  vi.mocked(prisma.clientProviderConnection.findUnique).mockResolvedValue({
    sharedMetaProfileId: "saved-b",
  } as never);
  expect(await (await GET(req("GET", "", "client-a"))).json()).toMatchObject({
    selectedId: "saved-b",
  });
});
it("preserves a private client-only connection until explicitly changed", async () => {
  vi.mocked(prisma.clientProviderConnection.findUnique).mockResolvedValue({
    credentials: encryptMetaToken(JSON.stringify(values)),
  } as never);
  const body = await (await GET(req("GET", "", "client-a"))).json();
  expect(body.selectedId).toBe("client");
  expect(body.profiles.at(-1)).toMatchObject({
    id: "client",
    name: "Person B · client connection",
    connected: true,
  });
});
it("rejects a foreign client before reading any profiles", async () => {
  vi.mocked(prisma.client.findFirst).mockResolvedValue(null);
  expect((await GET(req("GET", "", "foreign"))).status).toBe(404);
  expect(prisma.sharedMetaProfile.findMany).not.toHaveBeenCalled();
});
it("disconnects only the selected saved profile without deleting client bindings", async () => {
  expect((await DELETE(req("DELETE"))).status).toBe(200);
  expect(prisma.user.update).not.toHaveBeenCalled();
  const args = vi.mocked(prisma.sharedMetaProfile.updateMany).mock.calls[0][0];
  expect(args.where).toMatchObject({
    id: "saved-b",
    userId: "owner",
    credentials: expect.any(String),
  });
  expect(
    JSON.parse(decryptMetaToken(args.data.credentials as string)),
  ).toMatchObject({
    metaConnectedUserId: "fb-b",
    metaAccessToken: null,
    metaAdsEnabled: false,
  });
});
it("keeps the default identity when disconnected so reconnect restores it", async () => {
  expect((await DELETE(req("DELETE", "default"))).status).toBe(200);
  expect(prisma.user.update).toHaveBeenCalledWith({
    where: { id: "owner" },
    data: {
      metaAdsEnabled: false,
      metaAccessToken: null,
      metaTokenExpiresAt: null,
    },
  });
  expect(prisma.sharedMetaProfile.updateMany).not.toHaveBeenCalled();
});
it("cannot disconnect another owner's profile", async () => {
  vi.mocked(prisma.sharedMetaProfile.findFirst).mockResolvedValue(null);
  expect((await DELETE(req("DELETE", "foreign"))).status).toBe(404);
  expect(prisma.sharedMetaProfile.findFirst).toHaveBeenCalledWith({
    where: { id: "foreign", userId: "owner" },
  });
  expect(prisma.sharedMetaProfile.updateMany).not.toHaveBeenCalled();
});
it("requires authentication for listing and disconnecting", async () => {
  vi.mocked(auth).mockResolvedValue(null as never);
  expect((await GET(req())).status).toBe(401);
  expect((await DELETE(req("DELETE"))).status).toBe(401);
  expect(prisma.sharedMetaProfile.findMany).not.toHaveBeenCalled();
});
