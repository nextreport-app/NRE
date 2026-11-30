import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  auth: vi.fn(),
  list: vi.fn(),
  clients: vi.fn(),
  find: vi.fn(),
  update: vi.fn(),
  stage: vi.fn(),
  publish: vi.fn(),
  download: vi.fn(),
  user: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    templateConversionRequest: {
      findMany: m.list,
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
import { GET as list } from "../template-conversions/route";
import { PATCH as reply } from "../template-conversions/[id]/route";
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
  m.user.mockRejectedValue(new Error("temporary email lookup failure"));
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
