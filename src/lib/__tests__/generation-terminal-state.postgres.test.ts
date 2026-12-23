/** Deterministic worker races against a local database; no rendering, storage or provider calls. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "../prisma";
import { createReportWithinCapacity, failReportGeneration } from "../report-capacity";
import { completeReportGeneration } from "../report-generation-events";
const url = process.env.LAUNCH_TEST_DATABASE_URL;
const owners: string[] = [];
async function report() {
  const id = `terminal_${randomUUID()}`; owners.push(id);
  await prisma.user.create({ data: { id, email: `${id}@example.test`, emailVerified: new Date() } });
  const client = await prisma.client.create({ data: { userId: id, accountName: "Synthetic generation race" } });
  const created = await createReportWithinCapacity(id, { data: { clientId: client.id, status: "GENERATING" } });
  return { userId: id, id: created.id };
}
describe.skipIf(!url)("terminal generation outcomes on real PostgreSQL", () => {
  beforeAll(() => { if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname) || process.env.DATABASE_URL !== url) throw Error("Explicit disposable local database required."); });
  afterAll(async () => { await prisma.reportGenerationEvent.deleteMany({ where: { userId: { in: owners } } }); await prisma.user.deleteMany({ where: { id: { in: owners } } }); await prisma.$disconnect(); });
  it("does not let a late failure overwrite a completion committed after its initial read", async () => {
    const current = await report();
    let read!: () => void, resume!: () => void;
    const readReached = new Promise<void>(resolve => { read = resolve; });
    const continueFailure = new Promise<void>(resolve => { resume = resolve; });
    const transaction = prisma.$transaction.bind(prisma);
    const spy = vi.spyOn(prisma, "$transaction").mockImplementationOnce(((fn: (tx: Prisma.TransactionClient) => Promise<unknown>) => transaction(async tx => {
      const delegate = new Proxy(tx.report, { get(target, property, receiver) {
        if (property === "findUnique") return async (args: Prisma.ReportFindUniqueArgs) => { const value = await target.findUnique(args); read(); await continueFailure; return value; };
        const value = Reflect.get(target, property, receiver); return typeof value === "function" ? value.bind(target) : value;
      } });
      return fn(new Proxy(tx, { get(target, property, receiver) { return property === "report" ? delegate : Reflect.get(target, property, receiver); } }));
    }, { timeout: 20000 })) as never);
    const failure = failReportGeneration(current.id, "Synthetic stale worker failure");
    try {
      await readReached; spy.mockRestore();
      await completeReportGeneration({ where: { id: current.id }, data: {} });
    } finally { spy.mockRestore(); resume(); }
    await failure;
    expect((await prisma.report.findUniqueOrThrow({ where: { id: current.id } })).status).toBe("COMPLETE");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: current.userId } })).trialReportsUsed).toBe(1);
    expect(await prisma.reportGenerationEvent.count({ where: { reportId: current.id, outcome: "FAILED" } })).toBe(0);
  }, 30000);
  it("rejects completion after a failure has refunded its reserved trial credit", async () => {
    const current = await report();
    await failReportGeneration(current.id, "Synthetic final failure");
    await expect(completeReportGeneration({ where: { id: current.id }, data: {} })).rejects.toMatchObject({ status: 409 });
    await failReportGeneration(current.id, "A later worker must not replace the original failure");
    expect((await prisma.report.findUniqueOrThrow({ where: { id: current.id } })).status).toBe("FAILED");
    expect((await prisma.report.findUniqueOrThrow({ where: { id: current.id } })).errorMessage).toBe("Synthetic final failure");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: current.userId } })).trialReportsUsed).toBe(0);
    expect(await prisma.reportGenerationEvent.count({ where: { reportId: current.id, outcome: "COMPLETE" } })).toBe(0);
  });
});
