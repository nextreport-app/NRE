import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  user: vi.fn(),
  update: vi.fn(),
  ticket: vi.fn(),
  download: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: m.user },
    supportTicket: { updateMany: m.update, findUnique: m.ticket },
  },
}));
vi.mock("@/lib/report-download-response", () => ({
  reportDownloadResponse: m.download,
}));
import { PATCH } from "../admin/support/[id]/route";
import { GET } from "../admin/support/[id]/attachment/route";
const params = { params: Promise.resolve({ id: "ticket" }) };
const request = (status = "CLOSED", version = "2026-11-30T00:00:00.000Z") =>
  new Request("https://test/api/admin/support/ticket", {
    method: "PATCH",
    body: JSON.stringify({ status, expectedVersion: version }),
  });
beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({
    user: { id: "admin", email: "nextreport.net@gmail.com" },
  });
  m.user.mockResolvedValue({
    email: "nextreport.net@gmail.com",
    emailVerified: new Date(),
  });
  m.update.mockResolvedValue({ count: 1 });
  m.ticket.mockResolvedValue({
    attachmentUrl: "https://private.blob.test/ticket/file.csv",
    attachmentFileName: "evidence.csv",
  });
  m.download.mockImplementation(
    async () =>
      new Response("file", { headers: { "Content-Type": "application/pptx" } }),
  );
});
it("closes and reopens support tickets using a version guard", async () => {
  expect((await PATCH(request(), params)).status).toBe(200);
  expect(m.update).toHaveBeenCalledWith({
    where: { id: "ticket", updatedAt: new Date("2026-11-30T00:00:00.000Z") },
    data: { status: "CLOSED" },
  });
  expect((await PATCH(request("OPEN"), params)).status).toBe(200);
  expect(m.update.mock.calls[1][0].data.status).toBe("OPEN");
});
it("rejects invalid updates and stale tickets", async () => {
  expect((await PATCH(request("DONE"), params)).status).toBe(400);
  expect((await PATCH(request("CLOSED", "wrong"), params)).status).toBe(400);
  expect(m.update).not.toHaveBeenCalled();
  m.update.mockResolvedValue({ count: 0 });
  expect((await PATCH(request(), params)).status).toBe(409);
});
it.each([null, { user: { id: "customer", email: "customer@example.test" } }])(
  "denies non-admin updates and attachment reads",
  async (session) => {
    m.auth.mockResolvedValue(session);
    expect((await PATCH(request(), params)).status).toBe(404);
    expect((await GET(new Request("https://test"), params)).status).toBe(404);
    expect(m.update).not.toHaveBeenCalled();
    expect(m.ticket).not.toHaveBeenCalled();
    expect(m.download).not.toHaveBeenCalled();
  },
);
it("denies unverified owner identities", async () => {
  m.user.mockResolvedValue({
    email: "nextreport.net@gmail.com",
    emailVerified: null,
  });
  expect((await PATCH(request(), params)).status).toBe(404);
  expect((await GET(new Request("https://test"), params)).status).toBe(404);
});
it("streams private evidence behind admin authentication and handles missing attachments", async () => {
  const req = new Request("https://test");
  const response = await GET(req, params);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("application/octet-stream");
  expect(m.download).toHaveBeenCalledWith(
    req,
    "https://private.blob.test/ticket/file.csv",
    "evidence.csv",
  );
  m.ticket.mockResolvedValue(null);
  expect((await GET(req, params)).status).toBe(404);
});
