import { prisma } from "./prisma";
import { isAdminEmail } from "./subscription";
import { ServiceError } from "./service-error";
export type AdminSession = {
  user?: { id?: string; email?: string | null } | null;
} | null;
export function isVerifiedAdminAccount(
  user: { email: string; emailVerified?: Date | null } | null,
  sessionEmail?: string | null,
) {
  return (
    !!user?.emailVerified &&
    isAdminEmail(user.email) &&
    (!sessionEmail ||
      user.email.trim().toLowerCase() === sessionEmail.trim().toLowerCase())
  );
}
export async function adminAccess(
  session: AdminSession,
): Promise<"allowed" | "unverified" | "denied"> {
  const identity = session?.user;
  if (!identity?.id || !isAdminEmail(identity.email)) return "denied";
  const user = await prisma.user.findUnique({
    where: { id: identity.id },
    select: { email: true, emailVerified: true },
  });
  if (
    !user ||
    user.email.trim().toLowerCase() !== identity.email!.trim().toLowerCase()
  )
    return "denied";
  return isVerifiedAdminAccount(user, identity.email)
    ? "allowed"
    : "unverified";
}
export async function requireAdminAccess(session: AdminSession) {
  if ((await adminAccess(session)) !== "allowed")
    throw new ServiceError("Not found", 404);
}
