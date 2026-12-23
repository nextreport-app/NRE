import { mockRouteAuth } from "@/test/api-route-harness";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { jsonBody, mockSession, mockTrialUser } from "@/test/api-route-harness";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
    client: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      count: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      update: vi.fn(),
    },
  },
}));

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { GET, POST } from "../clients/route";

describe("GET /api/clients", () => {
  beforeEach(() => {
    mockRouteAuth(auth).mockReset();
    vi.mocked(prisma.client.findMany).mockReset();
  });

  it("returns 401 when unauthenticated", async () => {
    mockRouteAuth(auth).mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("lists clients for the signed-in user", async () => {
    mockRouteAuth(auth).mockResolvedValue(mockSession("user_1"));
    vi.mocked(prisma.client.findMany).mockResolvedValue([{ id: "c1", accountName: "Brand A" }] as never);

    const res = await GET();
    expect(res.status).toBe(200);
    const body = await jsonBody<{ clients: { id: string }[] }>(res);
    expect(body.clients).toHaveLength(1);
    expect(prisma.client.findMany).toHaveBeenCalledWith({
      where: { userId: "user_1" },
      orderBy: { createdAt: "desc" },
    });
  });
});

describe("POST /api/clients", () => {
  beforeEach(() => {
    mockRouteAuth(auth).mockReset();
    vi.mocked(prisma.user.findUnique).mockReset();
    vi.mocked(prisma.client.count).mockReset();
    vi.mocked(prisma.client.create).mockReset();
    vi.mocked(prisma.client.findUnique).mockReset();
    vi.mocked(prisma.user.update).mockReset();
    vi.mocked(prisma.$transaction).mockClear();
    vi.mocked(prisma.$transaction).mockImplementation((async (fn: (tx: typeof prisma) => unknown) => fn(prisma)) as never);
    vi.mocked(prisma.user.findUniqueOrThrow).mockResolvedValue(mockTrialUser() as never);
  });

  it("returns 401 when unauthenticated", async () => {
    mockRouteAuth(auth).mockResolvedValue(null);
    const res = await POST(new Request("http://localhost/api/clients", { method: "POST", body: "{}" }));
    expect(res.status).toBe(401);
  });

  it("returns 400 for invalid body", async () => {
    mockRouteAuth(auth).mockResolvedValue(mockSession("user_1"));
    vi.mocked(prisma.user.findUnique).mockResolvedValue(mockTrialUser() as never);
    vi.mocked(prisma.client.count).mockResolvedValue(0);

    const res = await POST(
      new Request("http://localhost/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountName: "" }),
      }),
    );
    expect(res.status).toBe(400);
  });

  it("creates a client when subscription and capacity allow", async () => {
    mockRouteAuth(auth).mockResolvedValue(mockSession("user_1"));
    vi.mocked(prisma.user.findUnique).mockResolvedValue(mockTrialUser() as never);
    vi.mocked(prisma.client.count).mockResolvedValue(0);
    vi.mocked(prisma.client.create).mockResolvedValue({
      id: "client_new",
      accountName: "Brand A",
      currency: "USD",
      timezone: "America/New_York",
      template: "DARK",
    } as never);
    vi.mocked(prisma.user.update).mockResolvedValue({} as never);

    const res = await POST(
      new Request("http://localhost/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountName: "Brand A",
          currency: "USD",
          timezone: "America/New_York",
          template: "DARK",
        }),
      }),
    );
    expect(res.status).toBe(201);
    const body = await jsonBody<{ client: { id: string } }>(res);
    expect(body.client.id).toBe("client_new");
  });

  it("recovers the same committed create after a lost response, even at the client limit", async () => {
    mockRouteAuth(auth).mockResolvedValue(mockSession("user_1"));
    const input = { accountName: "Retry brand", currency: "USD", timezone: "UTC", template: "DARK" };
    const requestId = "6797c260-5ec9-4c63-a2e2-60a2c434805f";
    let saved: { id: string; userId: string } | null = null;
    vi.mocked(prisma.client.findUnique).mockImplementation((async () => saved) as never);
    vi.mocked(prisma.client.count).mockResolvedValue(2);
    vi.mocked(prisma.client.create).mockImplementation((async ({ data }: { data: { id: string; userId: string } }) => {
      saved = { ...data, id: data.id!, userId: data.userId! } as typeof saved;
      return saved as never;
    }) as never);
    const request = () => new Request("http://localhost/api/clients", {
      method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": requestId }, body: JSON.stringify(input),
    });
    const first = await POST(request());
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    vi.mocked(prisma.client.count).mockResolvedValue(3);
    const retry = await POST(request());
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ client: { id: firstBody.client.id }, reused: true });
    expect(prisma.client.create).toHaveBeenCalledTimes(1);
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
    expect(prisma.client.count).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed retry keys before accessing the database", async () => {
    mockRouteAuth(auth).mockResolvedValue(mockSession("user_1"));
    const res = await POST(new Request("http://localhost/api/clients", { method: "POST", headers: { "Idempotency-Key": "invalid" }, body: "{}" }));
    expect(res.status).toBe(400);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
