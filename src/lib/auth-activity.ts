import { prisma } from "./prisma";
/** Called only by Auth.js's successful signIn event, never a session refresh. */
export async function recordSuccessfulSignIn(
  userId: string,
  verifiedGoogle: boolean,
) {
  const now = new Date();
  await prisma.user.update({
    where: { id: userId },
    data: {
      lastLoginAt: now,
      ...(verifiedGoogle ? { emailVerified: now } : {}),
    },
  });
}
