import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  receipt: vi.fn(),
  auth: vi.fn(),
  list: vi.fn(),
  count: vi.fn(),
  clients: vi.fn(),
  find: vi.fn(),
  update: vi.fn(),
  stage: vi.fn(),
  publish: vi.fn(),
  download: vi.fn(),
  user: vi.fn(),
}));
vi.mock("@/lib/template-conversions/notifications", () => ({
  deliverTemplateSubmission: m.receipt,
}));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    templateConversionRequest: {
      findMany: m.list,
      count: m.count,
      findFirst: m.find,
      updateMany: m.update,
    },
    client: { findMany: m.clients },
    user: { findUnique: m.user },
  },
}));
vi.mock("@/lib/subscription", () => ({
  isAdminEmail: (email: string) => email === "staff@example.test",
}));
vi.mock("@/lib/template-conversions/service", async () => {
  const { ServiceError } = await import("@/lib/service-error");
  return {
    SOURCE_LIMIT: 4194304,
    submitTemplateConversion: vi.fn(),
    stageConvertedTemplate: m.stage,
    publishConvertedTemplate: m.publish,
    requireTemplateReviewer: (email: string) => {
      if (email !== "staff@example.test")
        throw new ServiceError("Not found", 404);
    },
  };
});
vi.mock("@/lib/usage-rate-limit", () => ({
  enforceRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/report-download-response", () => ({
  reportDownloadResponse: m.download,
}));
vi.mock("@/lib/email", () => ({
  FROM_ADDRESS: "noreply@example.test",
  getResendClient: vi.fn(),
}));
import { submitTemplateConversion } from "@/lib/template-conversions/service";
import { GET as list, POST as submit } from "../template-conversions/route";
import {
  DELETE as remove,
  PATCH as reply,
} from "../template-conversions/[id]/route";
import { GET as download } from "../template-conversions/[id]/download/route";
import {
  POST as stage,
  PATCH as review,
} from "../admin/template-conversions/[id]/route";
import { GET as adminList } from "../admin/template-conversions/route";
const params = { params: Promise.resolve({ id: "request" }) };
beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({
    user: { id: "owner", email: "owner@example.test" },
  });
  m.user.mockImplementation(async (args: { where: { id: string } }) => ({
    email:
      args.where.id === "staff" ? "staff@example.test" : "owner@example.test",
    emailVerified: new Date(),
  }));
  m.count.mockResolvedValue(0);
  m.list.mockResolvedValue([]);
  m.clients.mockResolvedValue([]);
  m.update.mockResolvedValue({ count: 1 });
  m.download.mockResolvedValue(new Response("private file"));
});
it("lists only owned requests, excluding storage paths and private staff review notes", async () => {
  const response = await list();
  expect(response.status).toBe(200);
  const args = m.list.mock.calls[0][0];
  expect(args.where.userId).toBe("owner");
  expect(args.select.sourcePath).toBeUndefined();
  expect(args.select.reviewNotes).toBeUndefined();
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});
it("requires sign-in for customer listings and keeps non-staff out of every review path", async () => {
  expect(
    (
      await adminList(
        new Request("https://test/api/admin/template-conversions"),
      )
    ).status,
  ).toBe(404);
  expect(
    (await stage(new Request("https://test", { method: "POST" }), params))
      .status,
  ).toBe(404);
  expect(
    (await review(new Request("https://test", { method: "PATCH" }), params))
      .status,
  ).toBe(404);
  expect(m.stage).not.toHaveBeenCalled();
  expect(m.publish).not.toHaveBeenCalled();
  m.auth.mockResolvedValue(null);
  expect((await list()).status).toBe(401);
});
it("never serves another customer's source file", async () => {
  m.find.mockResolvedValue(null);
  expect(
    (await download(new Request("https://test/download"), params)).status,
  ).toBe(404);
  expect(m.find.mock.calls[0][0].where).toEqual({
    id: "request",
    userId: "owner",
    status: { not: "REMOVED" },
  });
  expect(m.download).not.toHaveBeenCalled();
});
it("keeps staged output unavailable to the owner but allows staff to inspect it", async () => {
  m.find.mockResolvedValue({
    status: "READY_FOR_REVIEW",
    mappedTemplate: { previewPath: "private-preview" },
  });
  expect(
    (await download(new Request("https://test/download?kind=preview"), params))
      .status,
  ).toBe(404);
  expect(m.download).not.toHaveBeenCalled();
  m.auth.mockResolvedValue({
    user: { id: "staff", email: "staff@example.test" },
  });
  expect(
    (await download(new Request("https://test/download?kind=preview"), params))
      .status,
  ).toBe(200);
  expect(m.download.mock.calls[0][1]).toBe("private-preview");
});
it("customer replies can only update their own needs-info request at its current version", async () => {
  const version = "2026-11-30T00:00:00.000Z";
  const response = await reply(
    new Request("https://test", {
      method: "PATCH",
      body: JSON.stringify({
        requirements: "Use the existing cover",
        expectedVersion: version,
        status: "APPROVED",
      }),
    }),
    params,
  );
  expect(response.status).toBe(200);
  expect(m.update.mock.calls[0][0]).toEqual({
    where: {
      id: "request",
      userId: "owner",
      status: "NEEDS_INFO",
      updatedAt: new Date(version),
    },
    data: { requirements: "Use the existing cover", status: "SUBMITTED" },
  });
});

it("keeps publication successful when the readiness notification lookup fails", async () => {
  m.auth.mockResolvedValue({
    user: { id: "staff", email: "staff@example.test" },
  });
  m.publish.mockResolvedValue("owner");
  m.user.mockImplementation(async (args: { where: { id: string } }) => {
    if (args.where.id === "staff")
      return { email: "staff@example.test", emailVerified: new Date() };
    throw new Error("temporary email lookup failure");
  });
  const response = await review(
    new Request("https://test", {
      method: "PATCH",
      body: JSON.stringify({
        action: "publish",
        expectedVersion: "2026-11-30T00:00:00.000Z",
        reviewNotes: "Reviewed samples and verified output",
        checks: {},
      }),
    }),
    params,
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, emailSent: false });
});

it("awaits receipt delivery after persisting a valid submission and returns its true status", async () => {
  vi.mocked(submitTemplateConversion).mockResolvedValue(
    "00000000-0000-4000-8000-000000000001",
  );
  m.receipt.mockResolvedValue({ receiptSent: false, teamNotified: true });
  const form = new FormData();
  form.set("file", new File(["test bytes"], "test.pptx"));
  form.set("name", "Test deck");
  const res = await submit(
    new Request("https://app.test/api/template-conversions", {
      method: "POST",
      body: form,
    }),
  );
  expect(res.status).toBe(201);
  expect(await res.json()).toEqual({
    id: "00000000-0000-4000-8000-000000000001",
    notifications: { receiptSent: false, teamNotified: true },
  });
  expect(m.receipt).toHaveBeenCalledWith(
    "00000000-0000-4000-8000-000000000001",
  );
  expect(
    vi.mocked(submitTemplateConversion).mock.invocationCallOrder[0],
  ).toBeLessThan(m.receipt.mock.invocationCallOrder[0]);
});
it("does not notify anyone for an invalid upload", async () => {
  const form = new FormData();
  form.set("name", "No file");
  expect(
    (
      await submit(
        new Request("https://app.test/api/template-conversions", {
          method: "POST",
          body: form,
        }),
      )
    ).status,
  ).toBe(400);
  expect(m.receipt).not.toHaveBeenCalled();
});
it("opens the exact submitted request for staff, including a request already in history", async () => {
  m.auth.mockResolvedValue({
    user: { id: "staff", email: "staff@example.test" },
  });
  m.list.mockResolvedValue([]);
  const res = await adminList(
    new Request(
      "https://app.test/api/admin/template-conversions?request=request-1",
    ),
  );
  expect(res.status).toBe(200);
  expect(m.list).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { id: "request-1", status: { not: "UPLOADING" } },
    }),
  );
});
it("does not allow a notification recipient's normal account to fetch staff requests", async () => {
  const res = await adminList(
    new Request(
      "https://app.test/api/admin/template-conversions?request=request-1",
    ),
  );
  expect(res.status).toBe(404);
  expect(m.list).not.toHaveBeenCalled();
});

it("blocks a claimed admin email whose ownership has not been verified", async () => {
  m.auth.mockResolvedValue({
    user: { id: "staff", email: "staff@example.test" },
  });
  m.user.mockResolvedValue({
    email: "staff@example.test",
    emailVerified: null,
  });
  const res = await adminList(
    new Request("https://test/api/admin/template-conversions"),
  );
  expect(res.status).toBe(404);
  expect(m.list).not.toHaveBeenCalled();
});

it("does not publish or stage templates for an unverified admin claim", async () => {
  m.auth.mockResolvedValue({
    user: { id: "staff", email: "staff@example.test" },
  });
  m.user.mockResolvedValue({
    email: "staff@example.test",
    emailVerified: null,
  });
  const patch = await review(
    new Request("https://test", {
      method: "PATCH",
      body: JSON.stringify({ action: "publish" }),
    }),
    params,
  );
  expect(patch.status).toBe(404);
  expect(m.publish).not.toHaveBeenCalled();
  const post = await stage(
    new Request("https://test", { method: "POST", body: new FormData() }),
    params,
  );
  expect(post.status).toBe(404);
  expect(m.stage).not.toHaveBeenCalled();
});
it("keeps an unverified admin claim scoped to its own downloads", async () => {
  m.auth.mockResolvedValue({
    user: { id: "staff", email: "staff@example.test" },
  });
  m.user.mockResolvedValue({
    email: "staff@example.test",
    emailVerified: null,
  });
  m.find.mockResolvedValue(null);
  expect(
    (await download(new Request("https://test/download"), params)).status,
  ).toBe(404);
  expect(m.find).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { id: "request", userId: "staff", status: { not: "REMOVED" } },
    }),
  );
});

it("closes duplicate requests without publication or deletion and can reopen them", async () => {
  m.auth.mockResolvedValue({
    user: { id: "staff", email: "staff@example.test" },
  });
  const patch = (action: string, customerMessage?: string) =>
    review(
      new Request("https://test", {
        method: "PATCH",
        body: JSON.stringify({
          action,
          customerMessage,
          expectedVersion: "2026-11-30T00:00:00.000Z",
        }),
      }),
      params,
    );
  expect((await patch("close")).status).toBe(400);
  expect((await patch("close", "Duplicate test upload.")).status).toBe(200);
  expect(m.update.mock.calls[0][0]).toMatchObject({
    where: {
      id: "request",
      status: {
        in: ["SUBMITTED", "IN_PROGRESS", "NEEDS_INFO", "READY_FOR_REVIEW"],
      },
    },
    data: { status: "CLOSED", customerMessage: "Duplicate test upload." },
  });
  expect(m.publish).not.toHaveBeenCalled();
  expect((await patch("reopen")).status).toBe(200);
  expect(m.update.mock.calls[1][0]).toMatchObject({
    where: { status: { in: ["CLOSED", "REJECTED"] } },
    data: { status: "IN_PROGRESS" },
  });
  m.update.mockResolvedValue({ count: 0 });
  expect((await patch("close", "Duplicate")).status).toBe(409);
});
it("includes manually closed requests in history and excludes them from active work", async () => {
  m.auth.mockResolvedValue({
    user: { id: "staff", email: "staff@example.test" },
  });
  await adminList(
    new Request("https://test/api/admin/template-conversions?history=1"),
  );
  expect(m.list.mock.calls[0][0].where.status.in).toContain("CLOSED");
  await adminList(new Request("https://test/api/admin/template-conversions"));
  expect(m.list.mock.calls[1][0].where.status.notIn).toContain("CLOSED");
});
it("searches and pages the full template queue instead of hiding requests beyond a fixed cap", async () => {
  m.auth.mockResolvedValue({
    user: { id: "staff", email: "staff@example.test" },
  });
  m.count.mockResolvedValue(125);
  const response = await adminList(
    new Request("https://test/api/admin/template-conversions?q=agency&page=3"),
  );
  expect(await response.json()).toMatchObject({ total: 125, page: 3 });
  expect(m.list.mock.calls[0][0]).toMatchObject({
    skip: 100,
    take: 50,
    where: {
      OR: expect.arrayContaining([
        { name: { contains: "agency", mode: "insensitive" } },
      ]),
    },
  });
});

it("lets the owner remove their own submission with a stale-version guard while preserving its assets", async () => {
  const version = "2026-11-30T00:00:00.000Z";
  const response = await remove(
    new Request("https://test", {
      method: "DELETE",
      body: JSON.stringify({
        expectedVersion: version,
        userId: "another-owner",
      }),
    }),
    params,
  );
  expect(await response.json()).toEqual({ ok: true, removed: true });
  expect(m.update).toHaveBeenCalledWith({
    where: {
      id: "request",
      userId: "owner",
      updatedAt: new Date(version),
      status: { notIn: ["UPLOADING", "REMOVED"] },
    },
    data: { status: "REMOVED" },
  });
  expect(m.publish).not.toHaveBeenCalled();
  m.update.mockResolvedValue({ count: 0 });
  expect(
    (
      await remove(
        new Request("https://test", {
          method: "DELETE",
          body: JSON.stringify({ expectedVersion: version }),
        }),
        params,
      )
    ).status,
  ).toBe(409);
});
it("requires authenticated ownership and a valid version to remove submissions", async () => {
  expect(
    (
      await remove(
        new Request("https://test", { method: "DELETE", body: "{}" }),
        params,
      )
    ).status,
  ).toBe(400);
  m.auth.mockResolvedValue(null);
  expect(
    (
      await remove(
        new Request("https://test", { method: "DELETE", body: "{}" }),
        params,
      )
    ).status,
  ).toBe(401);
  expect(m.update).not.toHaveBeenCalled();
});
it("hides removed submissions from customers and active review while preserving staff history", async () => {
  await list();
  expect(m.list.mock.calls[0][0].where.status.notIn).toContain("REMOVED");
  m.auth.mockResolvedValue({
    user: { id: "staff", email: "staff@example.test" },
  });
  await adminList(new Request("https://test/api/admin/template-conversions"));
  expect(m.list.mock.calls[1][0].where.status.notIn).toContain("REMOVED");
  await adminList(
    new Request("https://test/api/admin/template-conversions?history=1"),
  );
  expect(m.list.mock.calls[2][0].where.status.in).toContain("REMOVED");
});
