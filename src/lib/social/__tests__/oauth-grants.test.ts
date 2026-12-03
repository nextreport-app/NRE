import { beforeEach, afterEach, it, expect, vi } from "vitest";
vi.mock("../graph", async (original) => ({
  ...(await original<typeof import("../graph")>()),
  socialGraph: vi.fn(),
}));
import { socialGraph } from "../graph";
import {
  completeSocialOAuth,
  socialDeletionReceipt,
  readSocialDeletionReceipt,
} from "../oauth";
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("SOCIAL_META_APP_ID", "social-app");
  vi.stubEnv("SOCIAL_META_APP_SECRET", "social-secret");
  vi.stubEnv("AUTH_SECRET", "test-encryption-at-least-32-characters");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
function grant(next = false) {
  vi.mocked(socialGraph)
    .mockResolvedValueOnce({ access_token: "short" })
    .mockResolvedValueOnce({ access_token: "long", expires_in: 86400 })
    .mockResolvedValueOnce({ id: "123", name: "Owner" })
    .mockResolvedValueOnce({
      data: [
        { permission: "pages_show_list", status: "granted" },
        { permission: "pages_read_engagement", status: "granted" },
        { permission: "instagram_basic", status: "declined" },
      ],
    })
    .mockResolvedValueOnce({
      data: [{ id: "456", name: "Cafe", access_token: "page-grant" }],
      ...(next
        ? {
            paging: {
              next: "https://evil.test?access_token=secret",
              cursors: { after: "safe-cursor" },
            },
          }
        : {}),
    });
}
it("keeps a valid Page when Instagram permission is declined", async () => {
  grant();
  const result = await completeSocialOAuth("code", "https://app.test/callback");
  expect(result.pages).toEqual([
    {
      id: "456",
      name: "Cafe",
      category: null,
      token: "page-grant",
      instagramId: null,
      instagramUsername: null,
    },
  ]);
  expect(result.scopes).not.toContain("instagram_basic");
  expect(socialGraph).toHaveBeenCalledTimes(5);
});
it("paginates by bounded cursor without following Meta next URLs", async () => {
  grant(true);
  vi.mocked(socialGraph).mockResolvedValueOnce({
    data: [{ id: "789", name: "Shop", access_token: "page2" }],
  });
  const result = await completeSocialOAuth("code", "https://app.test/callback");
  expect(result.pages).toHaveLength(2);
  expect(socialGraph).toHaveBeenLastCalledWith(
    "me/accounts",
    expect.objectContaining({ after: "safe-cursor" }),
    "long",
  );
});
it("fails closed on an incomplete grant list so reconnect cannot delete undiscovered Pages", async () => {
  grant(true);
  vi.mocked(socialGraph).mockResolvedValueOnce({
    data: [],
    paging: {
      next: "https://provider.test",
      cursors: { after: "safe-cursor" },
    },
  });
  await expect(
    completeSocialOAuth("code", "https://app.test/callback"),
  ).rejects.toThrow("incomplete");
});
it("authenticates deletion receipts and exposes no user identifier", () => {
  vi.useFakeTimers();
  const receipt = socialDeletionReceipt("a".repeat(32));
  expect(receipt).not.toContain("social-deletion-complete");
  expect(readSocialDeletionReceipt(receipt)).toEqual({
    code: "a".repeat(32),
    completedAt: new Date().toISOString(),
  });
  expect(readSocialDeletionReceipt(receipt.slice(0,-5)+"abcde")).toBeNull();
  expect(
    readSocialDeletionReceipt(
      JSON.stringify({
        kind: "social-deletion-complete",
        code: "a".repeat(32),
        completedAt: Date.now(),
      }),
    ),
  ).toBeNull();
  vi.advanceTimersByTime(31 * 86400000);
  expect(readSocialDeletionReceipt(receipt)).toBeNull();
});
