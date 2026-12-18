/** Explicit disposable localhost database only. This suite never sends email. */
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import { prisma } from "../../prisma";
import { clientDeliverySettingsSchema } from "../model";
import {
  getClientDeliveryProfile,
  saveClientDeliveryProfile,
} from "../service";
const url = process.env.REPORTING_DESK_TEST_DATABASE_URL,
  owner = `profile_${randomUUID()}`,
  clientId = `client_${randomUUID()}`;
let created = false;
const settings = (prefix = "client") =>
  clientDeliverySettingsSchema.parse({
    to: [`${prefix}@example.test`],
    cc: ["copy@example.test"],
    bcc: ["hidden@example.test"],
    message: "Please review your report.",
    attachPptx: false,
  });
describe.skipIf(!url)("saved client delivery profiles on PostgreSQL", () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (
      !["localhost", "127.0.0.1"].includes(parsed.hostname) ||
      process.env.DATABASE_URL !== url
    )
      throw Error("Select a disposable localhost database explicitly.");
    await prisma.user.create({
      data: { id: owner, email: `${owner}@example.test` },
    });
    created = true;
  });
  beforeEach(async () => {
    await prisma.client.deleteMany({ where: { userId: owner } });
    await prisma.client.create({
      data: { id: clientId, userId: owner, accountName: "Disposable client" },
    });
  });
  afterAll(async () => {
    if (created) await prisma.user.delete({ where: { id: owner } });
    await prisma.$disconnect();
  });
  it("keeps recipient defaults inside their owned client and cascades on client removal", async () => {
    expect(await getClientDeliveryProfile(clientId, owner)).toBeNull();
    const saved = await saveClientDeliveryProfile(
      clientId,
      owner,
      settings(),
      null,
    );
    expect(
      (await getClientDeliveryProfile(clientId, owner))?.settings.bcc,
    ).toEqual(["hidden@example.test"]);
    await expect(
      getClientDeliveryProfile(clientId, "foreign"),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      saveClientDeliveryProfile(
        clientId,
        "foreign",
        settings("foreign"),
        saved!.version,
      ),
    ).rejects.toMatchObject({ status: 404 });
    expect(
      (await getClientDeliveryProfile(clientId, owner))?.settings.to,
    ).toEqual(["client@example.test"]);
    await prisma.client.delete({ where: { id: clientId } });
    expect(
      await prisma.clientReportDeliveryProfile.count({ where: { clientId } }),
    ).toBe(0);
  });
  it("allows one of several concurrent first writes and rejects stale-tab changes", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, (_, i) =>
        saveClientDeliveryProfile(
          clientId,
          owner,
          settings(`client${i}`),
          null,
        ),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const first = (await getClientDeliveryProfile(clientId, owner))!;
    const second = (await saveClientDeliveryProfile(
      clientId,
      owner,
      settings("new"),
      first.version,
    ))!;
    expect(second.version).not.toBe(first.version);
    await expect(
      saveClientDeliveryProfile(
        clientId,
        owner,
        settings("stale"),
        first.version,
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      (await getClientDeliveryProfile(clientId, owner))?.settings.to,
    ).toEqual(["new@example.test"]);
  });
  it("recovers a lost save response without rotating the version and preserves an intentionally cleared profile", async () => {
    const first = (await saveClientDeliveryProfile(
      clientId,
      owner,
      settings(),
      null,
    ))!;
    const retry = (await saveClientDeliveryProfile(
      clientId,
      owner,
      settings(),
      null,
    ))!;
    expect(retry.version).toBe(first.version);
    expect(
      await prisma.clientReportDeliveryProfile.count({ where: { clientId } }),
    ).toBe(1);
    const cleared = (await saveClientDeliveryProfile(
      clientId,
      owner,
      clientDeliverySettingsSchema.parse({ to: [] }),
      retry.version,
    ))!;
    expect(cleared.settings.to).toEqual([]);
    expect(cleared.version).not.toBe(retry.version);
    expect(
      (await getClientDeliveryProfile(clientId, owner))?.settings,
    ).toMatchObject({ to: [], cc: [], bcc: [] });
  });
  it("rejects invalid service input before writing a profile", async () => {
    await expect(
      saveClientDeliveryProfile(
        clientId,
        owner,
        { ...settings(), to: ["not-an-email"] },
        null,
      ),
    ).rejects.toThrow();
    expect(
      await prisma.clientReportDeliveryProfile.count({ where: { clientId } }),
    ).toBe(0);
  });
});
