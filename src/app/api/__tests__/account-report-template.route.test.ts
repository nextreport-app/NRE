import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ auth: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { update: m.update } } }));
import { PATCH } from "../account/report-template/route";
const request = (body: unknown) =>
  new Request("https://test/api/account/report-template", {
    method: "PATCH",
    body: JSON.stringify(body),
  });
beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({ user: { id: "owner" } });
  m.update.mockResolvedValue({ id: "owner" });
});
it("saves the account default only for the signed-in owner and leaves client designs untouched", async () => {
  const response = await PATCH(
    request({
      template: "LIGHT",
      userId: "other-owner",
      applyToExistingClients: true,
    }),
  );
  expect(response.status).toBe(200);
  expect(m.update).toHaveBeenCalledExactlyOnceWith({
    where: { id: "owner" },
    data: { defaultReportTemplate: "LIGHT" },
    select: { id: true },
  });
});
it.each(["LIGHT_CREAM", "agency-asset", null])(
  "rejects unsupported default %s",
  async (template) => {
    expect((await PATCH(request({ template }))).status).toBe(400);
    expect(m.update).not.toHaveBeenCalled();
  },
);
it("does not save without an authenticated owner", async () => {
  m.auth.mockResolvedValue(null);
  expect((await PATCH(request({ template: "DARK" }))).status).toBe(401);
  expect(m.update).not.toHaveBeenCalled();
});
