import { normalizeAuthEmail } from "./normalize-auth-email";

// Credentials may have been replaced by a saved login or a sign-in in a
// different tab. Only a current server session can confirm the submitted email.
export function loginIdentity(expected: string, user?: { id?: string; email?: string | null }) {
  if (!user?.id || !user.email || !expected) return "unconfirmed";
  return normalizeAuthEmail(user.email) === normalizeAuthEmail(expected) ? "matching" : "different";
}
