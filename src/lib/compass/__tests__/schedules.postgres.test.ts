/** Explicit local disposable database; email transport and provider evidence are synthetic. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, expect, it, describe, vi } from "vitest";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ send: vi.fn(), checkedAt: "2026-12-21T12:00:00Z" }));
vi.mock("../../email", () => ({ FROM_ADDRESS: "NextReport <hello@example.test>", getResendClient: () => ({ emails: { send: m.send } }) }));
vi.mock("../service", () => ({ loadCompassContext: async (_owner: string, clientId: string, days: 7 | 30, now: Date) => ({ client: { id: clientId, name: "Synthetic client", currency: "USD", timezone: "UTC" }, days, checkedAt: now.toISOString(), decisions: [], sources: ["meta", "ga4", "search"].map(id => ({ id, name: id, href: "/compass", status: "ready", timezone: "UTC", checkedAt: m.checkedAt, current: null, previous: null, metrics: [], note: "Synthetic evidence" })) }) }));
import { prisma } from "../../prisma";
import { runCompassSchedules } from "../schedules";

const url = process.env.LAUNCH_TEST_DATABASE_URL;
const owners: string[] = [];
async function seed(count: number, now: Date) {
  m.checkedAt = now.toISOString();
  const owner = `compass_launch_${randomUUID()}`; owners.push(owner);
  await prisma.user.create({ data: { id: owner, email: `${owner}@example.test`, emailVerified: now, planId: "agency_plus", paidThrough: new Date("2099-01-01") } });
  const clients = Array.from({ length: count }, () => `c${randomUUID().replaceAll("-", "")}`);
  await prisma.client.createMany({ data: clients.map(id => ({ id, userId: owner, accountName: "Synthetic client", timezone: "UTC", currency: "USD" })) });
  await prisma.compassSchedule.createMany({ data: clients.map(clientId => ({ clientId, enabled: true, days: 7, time: "00:00", timezone: "UTC", cycleToken: randomUUID(), nextDueAt: new Date(now.getTime() - 1000) })) });
  return { owner, clients };
}

describe.skipIf(!url)("daily briefing queue with real PostgreSQL", () => {
  beforeAll(() => {
    if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname) || process.env.DATABASE_URL !== url) throw Error("Explicit disposable local database required.");
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => {
    await prisma.emailDelivery.deleteMany({ where: { userId: { in: owners } } });
    await prisma.user.deleteMany({ where: { id: { in: owners } } });
    await prisma.$disconnect();
  });
  it("prepares a hundred due briefings in one tick using durable unique email intents", async () => {
    vi.stubEnv("RESEND_API_KEY", "synthetic-only"); m.send.mockClear(); m.send.mockResolvedValue({ data: { id: "synthetic-provider-ack" } });
    const now = new Date(), { owner, clients } = await seed(100, now);
    const result = await runCompassSchedules(now);
    expect(result).toMatchObject({ checked: 100, accepted: 100, failed: 0, remaining: 0 });
    expect(await prisma.emailDelivery.count({ where: { userId: owner, status: "ACCEPTED" } })).toBe(100);
    expect(await prisma.compassSchedule.count({ where: { clientId: { in: clients }, nextDueAt: { gt: now }, leaseUntil: null } })).toBe(100);
    expect(m.send).toHaveBeenCalledTimes(100);
  }, 60000);

  it("overlapping workers claim each due briefing only once", async () => {
    vi.stubEnv("RESEND_API_KEY", "synthetic-only"); m.send.mockClear(); m.send.mockResolvedValue({ data: { id: "synthetic-provider-ack" } });
    const now = new Date(), { owner } = await seed(8, now);
    const results = await Promise.all([runCompassSchedules(now), runCompassSchedules(now), runCompassSchedules(now)]);
    expect(results.reduce((n, result) => n + result.accepted, 0)).toBe(8);
    expect(await prisma.emailDelivery.count({ where: { userId: owner, status: "ACCEPTED" } })).toBe(8);
    expect(m.send).toHaveBeenCalledTimes(8);
  }, 60000);
});
