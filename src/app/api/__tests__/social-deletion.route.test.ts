import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { createHmac } from "node:crypto";
vi.mock("@/lib/prisma", () => ({
  prisma: { socialConnection: { deleteMany: vi.fn() } },
}));
import { prisma } from "@/lib/prisma";
import { POST } from "../social/meta/data-deletion/route";
import { POST as deauthorize } from "../social/meta/deauthorize/route";
import { readSocialDeletionReceipt } from "@/lib/social/oauth";
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("SOCIAL_META_APP_SECRET", "social-secret");
  vi.stubEnv("SOCIAL_META_APP_ID", "social-app");
  vi.stubEnv("AUTH_SECRET", "test-encryption-key-at-least-32-chars");
  vi.stubEnv("NEXTAUTH_URL", "https://app.test");
});
afterEach(() => vi.unstubAllEnvs());
const req = (signed: string, path = "data-deletion") =>
  new Request(`https://app.test/api/social/meta/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ signed_request: signed }),
  });
it.each([["data-deletion", POST], ["deauthorize", deauthorize]] as const)("rejects unsigned %s without touching connections", async (path, handler) => {
  expect((await handler(req("untrusted", path))).status).toBe(400);
  expect(prisma.socialConnection.deleteMany).not.toHaveBeenCalled();
});
it.each([["data-deletion", POST], ["deauthorize", deauthorize]] as const)("%s deletes only signed social grants and returns a verifiable completion receipt without identifiers", async (path, handler) => {
  const payload = Buffer.from(
      JSON.stringify({ algorithm: "HMAC-SHA256", user_id: "123" }),
    ).toString("base64url"),
    signed =
      createHmac("sha256", "social-secret")
        .update(payload)
        .digest("base64url") +
      "." +
      payload;
  const response = await handler(req(signed, path)),
    data = await response.json();
  expect(prisma.socialConnection.deleteMany).toHaveBeenCalledWith({
    where: { externalUserId: "123" },
  });
  expect(data.confirmation_code).toHaveLength(32);
  const receipt = readSocialDeletionReceipt(
    new URL(data.url).searchParams.get("receipt"),
  );
  expect(receipt?.code).toBe(data.confirmation_code);
  expect(data.url).not.toContain("user_id");
});
