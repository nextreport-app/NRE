import type { Prisma } from "@/generated/prisma/client";
import { OWNER_ADMIN_EMAILS } from "./admin-accounts";
export const PAID_ACCOUNT_PLANS = ["starter", "professional", "agency_plus"];
export function accountAccess(
  row: { planId: string; paidThrough: Date | null; trialEndsAt: Date },
  now = new Date(),
) {
  if (row.planId === "trial")
    return row.trialEndsAt > now ? "Trial" : "Trial expired";
  if (row.planId === "cancelled") return "Cancelled";
  if (PAID_ACCOUNT_PLANS.includes(row.planId))
    return row.paidThrough && row.paidThrough > now
      ? "Paid access"
      : "Paid access expired";
  return "Other";
}
export function subscriptionAccountWhere(
  filter: string,
  search: string,
  plan: string,
  now: Date,
): Prisma.UserWhereInput {
  const admins = [
    ...OWNER_ADMIN_EMAILS,
    ...(process.env.ADMIN_EMAILS ?? "").split(","),
  ]
    .map((email) => email.trim())
    .filter(Boolean);
  const activePaid = {
    planId: { in: PAID_ACCOUNT_PLANS },
    paidThrough: { gt: now },
  };
  return {
    AND: [
      {
        NOT: {
          OR: admins.map((email) => ({
            email: { equals: email, mode: "insensitive" as const },
          })),
        },
      },
      ...(search
        ? [
            {
              OR: [
                { email: { contains: search, mode: "insensitive" as const } },
                { name: { contains: search, mode: "insensitive" as const } },
              ],
            },
          ]
        : []),
      ...(PAID_ACCOUNT_PLANS.includes(plan) ? [{ planId: plan }] : []),
      ...(filter === "paid"
        ? [activePaid]
        : filter === "trial"
          ? [{ planId: "trial", trialEndsAt: { gt: now } }]
          : filter === "ending"
            ? [
                {
                  planId: "trial",
                  trialEndsAt: {
                    gt: now,
                    lte: new Date(now.getTime() + 3 * 86400000),
                  },
                },
              ]
            : filter === "expired"
              ? [
                  {
                    OR: [
                      { planId: "trial", trialEndsAt: { lte: now } },
                      { planId: "cancelled" },
                      {
                        planId: { in: PAID_ACCOUNT_PLANS },
                        OR: [
                          { paidThrough: null },
                          { paidThrough: { lte: now } },
                        ],
                      },
                    ],
                  },
                ]
              : []),
    ],
  };
}
