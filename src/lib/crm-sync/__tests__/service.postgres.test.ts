import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi, describe } from "vitest";
vi.mock("../provider", () => ({
  providerSession: vi.fn(async () => ({})),
  providerFields: vi.fn(),
  providerRecords: vi.fn(),
}));
vi.mock("../meta-spend", () => ({
  matchMetaSpend: vi.fn(async (_client, snapshot) => snapshot),
}));
vi.mock("@/lib/subscription", () => ({
  getSubscriptionStatus: () => ({ isBlocked: false }),
}));
import { prisma } from "@/lib/prisma";
import { connectCrm, syncCrm } from "../service";
import { providerFields, providerRecords } from "../provider";
import { config, fields } from "./fixture";
const url = process.env.CRM_TEST_DATABASE_URL;
describe.skipIf(!url)("disposable PostgreSQL CRM workflow", () => {
  const ids: string[] = [];
  beforeEach(() => {
    if (
      !url ||
      !["127.0.0.1", "localhost"].includes(new URL(url).hostname) ||
      process.env.DATABASE_URL !== url
    )
      throw Error("Explicit local database required");
    vi.stubEnv(
      "AUTH_SECRET",
      "disposable-crm-test-secret-longer-than-thirty-two",
    );
    vi.mocked(providerFields).mockResolvedValue(fields);
    vi.mocked(providerRecords).mockResolvedValue([]);
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    vi.unstubAllEnvs();
    await prisma.$disconnect();
  });
  async function setup() {
    const id = randomUUID();
    ids.push(id);
    await prisma.user.create({
      data: { id, email: `${id}@example.test`, emailVerified: new Date() },
    });
    const client = await prisma.client.create({
      data: {
        userId: id,
        accountName: "Disposable CRM",
        currency: "USD",
        timezone: "UTC",
      },
    });
    await connectCrm(
      client.id,
      id,
      { provider: "hubspot", token: "private-test-token" },
      null,
    );
    await prisma.crmSource.update({
      where: { clientId: client.id },
      data: { configJson: JSON.stringify(config) },
    });
    return { id, client };
  }
  it("encrypts credentials, isolates owners, preserves last good data on failed sync", async () => {
    const { id, client } = await setup();
    const stored = await prisma.crmSource.findUniqueOrThrow({
      where: { clientId: client.id },
    });
    expect(stored.credentials).not.toContain("private-test-token");
    await expect(syncCrm(client.id, "other-owner", 1)).rejects.toMatchObject({
      status: 404,
    });
    const good = await syncCrm(client.id, id, 1);
    expect(good?.snapshot).toBeTruthy();
    vi.mocked(providerRecords).mockRejectedValueOnce(Error("upstream"));
    await expect(syncCrm(client.id, id, 1)).rejects.toMatchObject({
      status: 502,
    });
    const failed = await prisma.crmSource.findUniqueOrThrow({
      where: { clientId: client.id },
    });
    expect(JSON.parse(failed.snapshotJson!)).toEqual(good!.snapshot);
    expect(failed.lastError).toBeTruthy();
    expect(failed.leaseToken).toBeNull();
  });
  it("admits only one concurrent sync and prevents an old worker overwriting a reconnected source", async () => {
    const { id, client } = await setup();
    let release!: () => void, started!: () => void;
    const entered = new Promise<void>((resolve) => {
      started = resolve;
    });
    vi.mocked(providerRecords).mockImplementationOnce(async () => {
      started();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return [];
    });
    const first = syncCrm(client.id, id, 1);
    await entered;
    await expect(syncCrm(client.id, id, 1)).rejects.toMatchObject({
      status: 409,
    });
    await connectCrm(
      client.id,
      id,
      { provider: "hubspot", token: "replacement-test-token" },
      1,
    );
    release();
    await expect(first).rejects.toMatchObject({ status: 409 });
    const saved = await prisma.crmSource.findUniqueOrThrow({
      where: { clientId: client.id },
    });
    expect(saved.version).toBe(2);
    expect(saved.snapshotJson).toBeNull();
    expect(saved.lastError).toBeNull();
    await prisma.client.delete({ where: { id: client.id } });
    expect(
      await prisma.crmSource.count({ where: { clientId: client.id } }),
    ).toBe(0);
  });
});
