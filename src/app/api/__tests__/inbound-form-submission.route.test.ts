import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ auth: vi.fn(), contact: vi.fn(), ticket: vi.fn(), user: vi.fn(), send: vi.fn(), reply: vi.fn(), limit: vi.fn() }));
vi.mock("@/lib/usage-rate-limit", () => ({ enforceRateLimit: m.limit, requestAddress: () => "test-ip" }));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { contactMessage: { create: m.contact }, supportTicket: { create: m.ticket }, user: { findUnique: m.user } } }));
vi.mock("@/lib/inbound-notifications", () => ({ sendInboundEmail: m.send, autoReplyFireAndForget: m.reply }));
vi.mock("@/lib/quality-agents/incidents", () => ({ recordQualityIncident: vi.fn() }));
vi.mock("@/lib/storage", () => ({ presignedPrivateBlobGetUrl: vi.fn(), readReportFile: vi.fn(), saveSupportTicketAttachment: vi.fn() }));
import { POST as contact } from "../contact/route";
import { POST as support } from "../support/route";
import { contactSchema } from "@/lib/validators/contact";
beforeEach(() => {
  vi.resetAllMocks();
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  m.user.mockResolvedValue({ id: "owner", planId: "trial" });
  m.contact.mockResolvedValue({ id: "contact" });
  m.ticket.mockResolvedValue({ id: "ticket" });
  m.send.mockResolvedValue({ success: true });
  m.limit.mockResolvedValue(null);
});
describe("optional contact fields at the actual submission boundary", () => {
  it("saves and delivers a Contact form's already-normalized null WhatsApp value", async () => {
    const payload = contactSchema.parse({ name: "Priya", email: "priya@example.test", whatsapp: "", subject: "General Enquiry", message: "Migration form regression test" });
    const response = await contact(new Request("https://nextreport.net/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }));
    expect(response.status).toBe(200);
    expect(m.contact).toHaveBeenCalledWith({ data: expect.objectContaining({ whatsapp: null, email: payload.email }) });
    expect(m.send).toHaveBeenCalledWith(expect.objectContaining({ channel: "contact", replyTo: payload.email }));
    expect(m.reply).toHaveBeenCalledWith(expect.objectContaining({ to: payload.email }));
  });
  it("does not turn malformed required fields into successful submissions", async () => {
    const response = await contact(new Request("https://nextreport.net/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Priya", email: null, whatsapp: null, subject: "General Enquiry", message: "Test" }) }));
    expect(response.status).toBe(400);
    expect(m.contact).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });
});
function supportRequest(phone?: string | Blob) {
  const data = new FormData();
  data.set("name", "Priya"); data.set("email", "priya@example.test"); data.set("category", "Other"); data.set("message", "The form should accept an omitted optional phone.");
  if (phone !== undefined) data.set("phone", phone);
  return new Request("https://nextreport.net/api/support", { method: "POST", body: data });
}
describe("Support multipart submission", () => {
  it("escapes names in notification and confirmation HTML without changing the saved ticket", async () => {
    const fields = new FormData();
    fields.set("name", "<b>Audit & team</b>"); fields.set("email", "audit@example.test"); fields.set("category", "Other"); fields.set("message", "<strong>Test & details</strong>");
    const response = await support(new Request("https://nextreport.test/api/support", { method: "POST", body: fields }));
    expect(response.status).toBe(200);
    expect(m.ticket.mock.calls[0][0].data.name).toBe("<b>Audit & team</b>");
    expect(m.send.mock.calls[0][0].html).toContain("&lt;b&gt;Audit &amp; team&lt;/b&gt;");
    expect(m.send.mock.calls[0][0].html).toContain("&lt;strong&gt;Test &amp; details&lt;/strong&gt;");
    expect(m.reply.mock.calls[0][0].html).not.toContain("<b>Audit");
  });
  it.each([undefined, "", "+91 9876543210"])("accepts a real FormData submission with phone %s", async phone => {
    const response = await support(supportRequest(phone));
    expect(response.status).toBe(200);
    expect(m.ticket).toHaveBeenCalledWith({ data: expect.objectContaining({ userId: "owner", phone: phone || null }) });
    expect(m.send).toHaveBeenCalledWith(expect.objectContaining({ channel: "support", replyTo: "priya@example.test" }));
    expect(m.reply).toHaveBeenCalledWith(expect.objectContaining({ to: "priya@example.test" }));
  });
  it("rejects unauthenticated submissions", async () => {
    m.auth.mockResolvedValue(null);
    expect((await support(supportRequest())).status).toBe(401);
    expect(m.ticket).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });
  it("rejects a file supplied as phone without saving or sending", async () => {
    expect((await support(supportRequest(new Blob(["not a phone"])))).status).toBe(400);
    expect(m.ticket).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });
});
