import { afterEach, beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ user: vi.fn() }));
vi.mock("../prisma", () => ({ prisma: { user: { findUnique: m.user } } }));
import { adminAccess, requireAdminAccess } from "../admin-access";
import { isAdminEmail } from "../subscription";
const owner = { user: { id: "owner", email: "nextreport.net@gmail.com" } };
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ADMIN_EMAILS", "");
  m.user.mockResolvedValue({
    email: "nextreport.net@gmail.com",
    emailVerified: new Date(),
  });
});
afterEach(() => vi.unstubAllEnvs());
it("authorizes the explicitly approved owner without requiring a production env edit", async () => {
  expect(isAdminEmail("NEXTREPORT.NET@GMAIL.COM")).toBe(true);
  expect(await adminAccess(owner)).toBe("allowed");
});
it("keeps existing additional admin identities configurable", async () => {
  vi.stubEnv("ADMIN_EMAILS", " STAFF@example.test ");
  m.user.mockResolvedValue({
    email: "staff@example.test",
    emailVerified: new Date(),
  });
  expect(
    await adminAccess({ user: { id: "staff", email: "staff@example.test" } }),
  ).toBe("allowed");
});
it("does not grant the uploader or a notification recipient admin access", async () => {
  vi.stubEnv("TEMPLATE_NOTIFY_EMAILS", "msharma.dashclicks@gmail.com");
  expect(
    await adminAccess({
      user: { id: "customer", email: "msharma.dashclicks@gmail.com" },
    }),
  ).toBe("denied");
  expect(m.user).not.toHaveBeenCalled();
});
it("rejects an unverified claim to the owner's email", async () => {
  m.user.mockResolvedValue({
    email: "nextreport.net@gmail.com",
    emailVerified: null,
  });
  expect(await adminAccess(owner)).toBe("unverified");
  await expect(requireAdminAccess(owner)).rejects.toMatchObject({
    status: 404,
  });
});
it("rejects stale or mismatched session identities", async () => {
  m.user.mockResolvedValue({
    email: "another@example.test",
    emailVerified: new Date(),
  });
  expect(await adminAccess(owner)).toBe("denied");
});
it.each([
  null,
  { user: { email: "nextreport.net@gmail.com" } },
  { user: { id: "missing", email: null } },
])("denies missing authenticated identity %s", async (session) => {
  expect(await adminAccess(session)).toBe("denied");
  expect(m.user).not.toHaveBeenCalled();
});
