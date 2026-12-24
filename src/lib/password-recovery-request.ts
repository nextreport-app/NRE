import { fetchWithTimeout } from "./browser-request";

type RecoveryInput = { email: string } | { token: string; password: string };
type RecoveryResult = { ok: true; email?: string } | { ok: false; error: string };

// Losing the response does not mean the server failed to send mail or save
// the new password. Never replay either write automatically.
export async function submitRecovery(input: RecoveryInput): Promise<RecoveryResult> {
  const requestLink = "email" in input;
  const unknown = requestLink
    ? "We couldn't confirm the request. Check your inbox before requesting another link."
    : "We couldn't confirm the update. Try logging in with your new password before requesting another link.";
  try {
    const response = await fetchWithTimeout(
      requestLink ? "/api/auth/forgot-password" : "/api/auth/reset-password",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      },
    );
    const data = await response.json();
    if (!response.ok) {
      return { ok: false, error: typeof data?.error === "string" && data.error.trim() ? data.error : unknown };
    }
    if (typeof data?.message !== "string" || !data.message.trim()) {
      return { ok: false, error: unknown };
    }
    return { ok: true, email: typeof data.email === "string" ? data.email.trim() : undefined };
  } catch {
    return { ok: false, error: unknown };
  }
}
