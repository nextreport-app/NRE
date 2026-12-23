import { enforceRateLimit, requestAddress } from "./usage-rate-limit";

/** Shared budgets across public forms, so switching endpoints cannot bypass them. */
export async function limitPublicForm(req: Request, email: string) {
  const addressLimit = await enforceRateLimit("public-form-ip", requestAddress(req), 10, 900);
  if (addressLimit) return addressLimit;
  return enforceRateLimit("public-form-email", email.trim().toLowerCase(), 3, 3600);
}
