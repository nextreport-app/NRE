import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ create: vi.fn(), upsert: vi.fn(), send: vi.fn(), reply: vi.fn(), limit: vi.fn(), address: "test-ip" }));
vi.mock("@/lib/prisma", () => ({ prisma: { contactMessage: { create: m.create }, waitlistEntry: { upsert: m.upsert } } }));
vi.mock("@/lib/inbound-notifications", () => ({ sendInboundEmail: m.send, autoReplyFireAndForget: m.reply }));
vi.mock("@/lib/usage-rate-limit", () => ({ enforceRateLimit: m.limit, requestAddress: () => m.address }));
import { POST as contact } from "../contact/route";
import { POST as demo } from "../book-demo/route";
import { POST as newsletter } from "../waitlist/route";
const routes = [
  { name: "contact", post: contact, body: { name: '<b>Audit & "team"</b>', email: "visitor@example.test", subject: "General Enquiry", message: '<a href="https://example.test">Example & details</a>' } },
  { name: "demo", post: demo, body: { name: '<b>Audit & "team"</b>', email: "visitor@example.test", company: '<img src="https://example.test/image">', teamSize: "Just me", message: '<a href="https://example.test">Example & details</a>' } },
  { name: "newsletter", post: newsletter, body: { email: "visitor@example.test", country: "<b>IN</b>" } },
];
const request = (name: string, body: unknown) => new Request(`https://nextreport.test/api/${name}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
beforeEach(() => {
  vi.clearAllMocks(); m.address = "test-ip";
  m.create.mockResolvedValue({}); m.upsert.mockResolvedValue({}); m.send.mockResolvedValue({ success: true }); m.limit.mockResolvedValue(null);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); });
describe.each(routes)("public $name form", ({ name, post, body }) => {
  it("escapes visitor text in both emails while preserving the original enquiry", async () => {
    expect((await post(request(name, body))).status).toBe(200);
    const notification = m.send.mock.calls[0][0];
    expect(notification.html).not.toMatch(/<b>|<img|<a href="https:\/\/example/);
    expect(notification.html).toContain("&lt;");
    if (name !== "newsletter") {
      expect(notification.html).toContain("&amp;");
      expect(m.create.mock.calls[0][0].data.name).toBe(body.name);
      expect(m.reply.mock.calls[0][0].html).toContain("&lt;b&gt;Audit");
      expect(m.reply.mock.calls[0][0].html).not.toContain('<a href="https://example');
    }
  });
  it("stops before storage or email when the shared budget rejects the request", async () => {
    m.limit.mockResolvedValue(new Response(JSON.stringify({ error: "Too many requests" }), { status: 429, headers: { "Retry-After": "900" } }));
    const response = await post(request(name, body));
    expect(response.status).toBe(429); expect(response.headers.get("Retry-After")).toBe("900");
    expect(m.create).not.toHaveBeenCalled(); expect(m.upsert).not.toHaveBeenCalled(); expect(m.send).not.toHaveBeenCalled(); expect(m.reply).not.toHaveBeenCalled();
  });
  it("does not acknowledge an enquiry that failed both storage and team delivery", async () => {
    m.create.mockRejectedValue(new Error("Synthetic database outage")); m.upsert.mockRejectedValue(new Error("Synthetic database outage")); m.send.mockResolvedValue({ success: false });
    expect((await post(request(name, body))).status).toBe(500); expect(m.reply).not.toHaveBeenCalled();
  });
  it("keeps accepting enquiries saved during an email-provider outage", async () => {
    m.send.mockResolvedValue({ success: false });
    expect((await post(request(name, body))).status).toBe(200);
  });
  it("rejects oversized fields before storage or delivery", async () => {
    const oversized = name === "newsletter" ? { ...body, email: "x".repeat(255) + "@example.test" } : { ...body, message: "x".repeat(5001) };
    expect((await post(request(name, oversized))).status).toBe(400);
    expect(m.send).not.toHaveBeenCalled(); expect(m.create).not.toHaveBeenCalled(); expect(m.upsert).not.toHaveBeenCalled();
  });
});
it("shares the recipient budget across endpoints and visitor addresses", async () => {
  const buckets = new Map<string, number>();
  m.limit.mockImplementation(async (scope: string, subject: string, limit: number) => {
    const key = JSON.stringify([scope, subject]), count = (buckets.get(key) ?? 0) + 1; buckets.set(key, count);
    return count > limit ? new Response(null, { status: 429 }) : null;
  });
  for (let i = 0; i < 4; i++) {
    m.address = `test-ip-${i}`; const route = routes[i % routes.length];
    expect((await route.post(request(route.name, route.body))).status).toBe(i < 3 ? 200 : 429);
  }
  expect(m.send).toHaveBeenCalledTimes(3);
});
it("bounds one visitor across different recipient addresses and endpoints", async () => {
  const buckets = new Map<string, number>();
  m.limit.mockImplementation(async (scope: string, subject: string, limit: number) => {
    const key = JSON.stringify([scope, subject]), count = (buckets.get(key) ?? 0) + 1; buckets.set(key, count);
    return count > limit ? new Response(null, { status: 429 }) : null;
  });
  for (let i = 0; i < 11; i++) {
    const route = routes[i % routes.length];
    expect((await route.post(request(route.name, { ...route.body, email: `visitor-${i}@example.test` }))).status).toBe(i < 10 ? 200 : 429);
  }
  expect(m.send).toHaveBeenCalledTimes(10);
});
