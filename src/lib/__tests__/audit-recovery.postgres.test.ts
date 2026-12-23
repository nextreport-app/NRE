/** Opt-in disposable LOCAL PostgreSQL only. No provider, generation or email operations. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/report-schedules/health", () => ({ schedulerHealth: async () => ({ healthy: false }) }));
vi.mock("@/lib/nre/wizard-upload-session", () => ({
  loadWizardUploadSession: async () => ({ platform: "META", metaAdAccountId: "act_audit", rows: [{ campaign_name: "Campaign" }] }),
}));
import { prisma } from "../prisma";
import { createClientOnceWithinCapacity } from "../atomic-client-create";
import { saveWizardSchedule } from "../report-schedules/service";

const url = process.env.AUDIT_TEST_DATABASE_URL;
const users: string[] = [];
async function owner() {
  const id = `audit_${randomUUID()}`;
  users.push(id);
  return prisma.user.create({ data: { id, email: `${id}@example.test`, emailVerified: new Date() } });
}
const clientInput = { accountName: "Audit business", currency: "USD" as const, timezone: "UTC", template: "DARK" as const };
const settings = {
  cadence: "WEEKLY", intervalDays: 7, reportDays: 7, reportType: "DAY_BREAKDOWN",
  anchorDate: "2099-01-02", monthDay: 2, weekday: 5, time: "10:00", timezone: "UTC",
  campaignNames: ["Campaign"], recipients: ["test@example.test"],
  wizardOptions: { campaignObjectives: { campaign: { resultLabel: "LEADS", costLabel: "Cost per lead" } } },
};
describe.skipIf(!url)("audit recovery with real PostgreSQL", () => {
  beforeAll(() => {
    if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname) || process.env.DATABASE_URL !== url)
      throw Error("Explicit disposable local database required.");
  });
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.$disconnect();
  });
  it("serializes concurrent retries into one client and one consumed slot", async () => {
    const user = await owner();
    const requestId = randomUUID();
    const results = await Promise.all(Array.from({ length: 8 }, () => createClientOnceWithinCapacity(user.id, clientInput, requestId)));
    expect(new Set(results.map(r => r.client.id)).size).toBe(1);
    expect(results.filter(r => !r.reused)).toHaveLength(1);
    expect(await prisma.client.count({ where: { userId: user.id } })).toBe(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).clientsCreatedCount).toBe(1);
    await createClientOnceWithinCapacity(user.id, { ...clientInput, accountName: "Second" });
    await createClientOnceWithinCapacity(user.id, { ...clientInput, accountName: "Third" });
    expect((await createClientOnceWithinCapacity(user.id, clientInput, requestId)).reused).toBe(true);
    await expect(createClientOnceWithinCapacity(user.id, clientInput, randomUUID())).rejects.toThrow("active clients");
  });
  it("scopes retry identities to the signed-in owner", async () => {
    const a = await owner(), b = await owner(), requestId = randomUUID();
    const first = await createClientOnceWithinCapacity(a.id, clientInput, requestId);
    const second = await createClientOnceWithinCapacity(b.id, clientInput, requestId);
    expect(first.client.id).not.toBe(second.client.id);
    expect(second.client.userId).toBe(b.id);
  });
  it("keeps independent schedules and deduplicates simultaneous schedule retries", async () => {
    const user = await owner();
    const { client } = await createClientOnceWithinCapacity(user.id, { ...clientInput, metaAdAccountId: "act_audit" });
    const requestId = randomUUID();
    const results = await Promise.all(Array.from({ length: 5 }, () => saveWizardSchedule(client.id, user.id, settings, "local-source", undefined, requestId)));
    expect(new Set(results.map(r => r.id)).size).toBe(1);
    const next = await saveWizardSchedule(client.id, user.id, { ...settings, intervalDays: 14 }, "local-source", undefined, randomUUID());
    expect(next.id).not.toBe(results[0].id);
    expect(await prisma.reportSchedule.count({ where: { clientId: client.id } })).toBe(2);
    const overdue = new Date("2020-01-09T10:00Z");
    const past = { ...settings, anchorDate: "2020-01-02" };
    await prisma.reportSchedule.update({ where: { id: results[0].id }, data: { nextRunAt: overdue, settingsJson: JSON.stringify(past) } });
    const changed = await saveWizardSchedule(client.id, user.id, { ...past, recipients: ["changed@example.test"] }, "local-source", results[0].id, randomUUID());
    expect(changed.nextRunAt).toEqual(overdue);
    expect(JSON.parse(changed.settingsJson).anchorDate).toBe("2020-01-02");
    expect((await prisma.reportSchedule.findUniqueOrThrow({ where: { id: next.id } })).settingsJson).toBe(next.settingsJson);
  });
});
