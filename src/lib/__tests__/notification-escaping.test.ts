import { afterEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("../email", () => ({ FROM_ADDRESS: "NextReport <hello@nextreport.net>", getResendClient: () => ({ emails: { send: m.send } }) }));
import { notifyBillingNewSubscription } from "../inbound-notifications";
import { notifyAdminNewSignup } from "../admin-signup-notification";
afterEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); });
it.each(["signup", "billing"])("keeps account names as plain text in the %s notification", async kind => {
  vi.stubEnv("RESEND_API_KEY", "audit-mocked-mail"); m.send.mockResolvedValue({ data: { id: "audit" }, error: null });
  const name = '<a href="https://example.test">Audit & team</a>', email = "audit@example.test";
  if (kind === "signup") notifyAdminNewSignup({ email, name, provider: "credentials" });
  else notifyBillingNewSubscription({ email, name, planId: "starter", paymentId: "audit-payment" });
  await vi.waitFor(() => expect(m.send).toHaveBeenCalledTimes(1));
  const payload = m.send.mock.calls[0][0];
  expect(payload.html).toContain("&lt;a href=&quot;https://example.test&quot;&gt;Audit &amp; team&lt;/a&gt;");
  expect(payload.html).not.toContain('<a href="https://example.test">');
  expect(payload.text).toContain(name); expect(payload.replyTo).toBe(email);
});
