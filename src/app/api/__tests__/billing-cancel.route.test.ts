import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  cancel: vi.fn(), fetch: vi.fn(),
  user: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
}));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/razorpay", () => ({ razorpayClient: () => ({ subscriptions: mocks }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: mocks.user } }));
import { POST } from "../billing/cancel/route";

describe("cancel automatic renewal", () => {
  let linked: string | null;
  beforeEach(() => {
    vi.resetAllMocks();
    linked = "old";
    mocks.cancel.mockImplementation(async id => ({ id, status: "cancelled" }));
    mocks.fetch.mockResolvedValue({ id: "old", status: "active" });
    mocks.auth.mockResolvedValue({ user: { id: "owner" } });
    mocks.user.findUnique.mockImplementation(async () => ({ razorpaySubscriptionId: linked }));
    mocks.user.updateMany.mockImplementation(async ({ where }) => {
      if (where.razorpaySubscriptionId !== linked) return { count: 0 };
      linked = null;
      return { count: 1 };
    });
  });

  it("rejects unauthenticated requests without calling billing", async () => {
    mocks.auth.mockResolvedValue(null);
    expect((await POST()).status).toBe(401);
    expect(mocks.user.findUnique).not.toHaveBeenCalled();
    expect(mocks.cancel).not.toHaveBeenCalled();
  });

  it("does not write over a later checkout when already unlinked", async () => {
    linked = null;
    expect((await POST()).status).toBe(200);
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(mocks.user.update).not.toHaveBeenCalled();
    expect(mocks.user.updateMany).not.toHaveBeenCalled();
  });

  it("removes only the matching renewal and preserves paid access", async () => {
    expect((await POST()).status).toBe(200);
    expect(mocks.cancel).toHaveBeenCalledWith("old", false);
    expect(mocks.user.updateMany).toHaveBeenCalledWith({
      where: { id: "owner", razorpaySubscriptionId: "old" },
      data: { razorpaySubscriptionId: null },
    });
    expect(linked).toBeNull();
  });

  it("accepts the original cancellation webhook winning the race", async () => {
    mocks.cancel.mockImplementationOnce(async () => { linked = null; return { id: "old", status: "cancelled" }; });
    expect((await POST()).status).toBe(200);
    expect(mocks.user.update).not.toHaveBeenCalled();
  });

  it("leaves a replacement visible and cancellable after a delayed response", async () => {
    mocks.cancel.mockImplementationOnce(async () => { linked = "replacement"; return { id: "old", status: "cancelled" }; });
    const res = await POST();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/refresh/i);
    expect(linked).toBe("replacement");
    expect(mocks.cancel).toHaveBeenCalledExactlyOnceWith("old", false);
    expect((await POST()).status).toBe(200);
    expect(mocks.cancel).toHaveBeenLastCalledWith("replacement", false);
    expect(linked).toBeNull();
  });

  it("keeps the link when the provider rejects cancellation", async () => {
    mocks.cancel.mockRejectedValueOnce(new Error("test cancellation failure"));
    expect((await POST()).status).toBeGreaterThanOrEqual(400);
    expect(mocks.user.updateMany).not.toHaveBeenCalled();
    expect(linked).toBe("old");
  });

  it.each(["active", "pending", "halted"])("keeps %s renewals visible until confirmed", async status => {
    mocks.cancel.mockResolvedValue({ id: "old", status });
    mocks.fetch.mockResolvedValue({ id: "old", status });
    expect((await POST()).status).toBe(503);
    expect(linked).toBe("old");
  });

  it("rejects a terminal status belonging to another subscription", async () => {
    mocks.cancel.mockResolvedValue({ id: "other", status: "cancelled" });
    mocks.fetch.mockResolvedValue({ id: "other", status: "cancelled" });
    expect((await POST()).status).toBe(503);
    expect(linked).toBe("old");
  });

  it("reconciles a lost response without repeating cancellation", async () => {
    mocks.cancel.mockRejectedValueOnce(new Error("timeout"));
    mocks.fetch.mockResolvedValue({ id: "old", status: "cancelled" });
    expect((await POST()).status).toBe(200);
    expect((await POST()).status).toBe(200);
    expect(mocks.cancel).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).toHaveBeenCalledWith("old");
    expect(linked).toBeNull();
  });
});
