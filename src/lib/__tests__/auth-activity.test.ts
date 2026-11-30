import { afterEach, expect, it, vi } from "vitest";
const update = vi.hoisted(() => vi.fn());
vi.mock("../prisma", () => ({ prisma: { user: { update } } }));
import { recordSuccessfulSignIn } from "../auth-activity";
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});
it("records successful password sign-ins without changing email verification", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
  await recordSuccessfulSignIn("owner", false);
  expect(update).toHaveBeenCalledWith({
    where: { id: "owner" },
    data: { lastLoginAt: new Date() },
  });
});
it("records successful verified Google sign-ins and verified email together", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
  await recordSuccessfulSignIn("owner", true);
  expect(update).toHaveBeenCalledWith({
    where: { id: "owner" },
    data: { lastLoginAt: new Date(), emailVerified: new Date() },
  });
});
