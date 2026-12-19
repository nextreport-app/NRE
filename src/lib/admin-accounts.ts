/** Owner-approved admin identities. These are identities, never passwords or tokens.
 * Privileged routes also require verified ownership of the account email.
 * ADMIN_EMAILS can authorize additional staff without changing this owner identity.
 */
export const OWNER_ADMIN_EMAILS: readonly string[] = [
  "nextreport.net@gmail.com",
];
