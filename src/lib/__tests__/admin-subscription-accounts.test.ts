import { expect, it, afterEach, vi } from "vitest";
import {
  accountAccess,
  subscriptionAccountWhere,
} from "../admin-subscription-accounts";
const now = new Date("2026-12-07T10:00:00Z");
afterEach(() => vi.unstubAllEnvs());
it("classifies trial and paid expiry at the exact access boundary", () => {
  const user = { planId: "trial", trialEndsAt: now, paidThrough: null };
  expect(accountAccess(user, now)).toBe("Trial expired");
  expect(
    accountAccess({ ...user, trialEndsAt: new Date(now.getTime() + 1) }, now),
  ).toBe("Trial");
  expect(
    accountAccess({ ...user, planId: "professional", paidThrough: now }, now),
  ).toBe("Paid access expired");
  expect(
    accountAccess(
      {
        ...user,
        planId: "professional",
        paidThrough: new Date(now.getTime() + 1),
      },
      now,
    ),
  ).toBe("Paid access");
  expect(
    accountAccess(
      {
        ...user,
        planId: "cancelled",
        paidThrough: new Date(now.getTime() + 86400000),
      },
      now,
    ),
  ).toBe("Cancelled");
});
it("restricts ending-soon trials to the next 72 hours, excluding already expired trials", () => {
  const where = subscriptionAccountWhere("ending", "", "", now);
  expect(where.AND).toContainEqual({
    planId: "trial",
    trialEndsAt: { gt: now, lte: new Date(now.getTime() + 3 * 86400000) },
  });
});
it("excludes owner and configured staff regardless of email case and combines search with purchased tier access", () => {
  vi.stubEnv("ADMIN_EMAILS", "STAFF@example.test");
  const where = subscriptionAccountWhere("paid", "buyer", "agency_plus", now);
  expect(where.AND).toContainEqual({
    NOT: {
      OR: expect.arrayContaining([
        { email: { equals: "nextreport.net@gmail.com", mode: "insensitive" } },
        { email: { equals: "STAFF@example.test", mode: "insensitive" } },
      ]),
    },
  });
  expect(where.AND).toContainEqual({
    planId: { in: ["starter", "professional", "agency_plus"] },
    paidThrough: { gt: now },
  });
  expect(where.AND).toContainEqual({ planId: "agency_plus" });
  expect(JSON.stringify(where)).toContain('"contains":"buyer"');
});
