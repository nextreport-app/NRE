/** Opt-in disposable localhost database; Meta responses are synthetic and email is only queued. */
import { randomUUID } from "node:crypto";
import {
  beforeAll,
  beforeEach,
  afterEach,
  afterAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
vi.mock("../graph", async (original) => ({
  ...(await original<typeof import("../graph")>()),
  socialGraph: vi.fn(),
}));
const send = vi.hoisted(() => vi.fn());
vi.mock("../../email", () => ({
  FROM_ADDRESS: "NextReport <hello@nextreport.net>",
  getResendClient: () => ({ emails: { send } }),
}));
vi.mock("../../meta-token-storage", () => ({
  decryptMetaToken: () => "synthetic-private-token",
}));
import { prisma } from "../../prisma";
import { socialGraph, SocialGraphError } from "../graph";
import {
  runCoachCaptures,
  capturedPost,
  coachNotifications,
} from "../coach-capture";
import { queueCoachReminders } from "../coach-mailer";
import { deliverQueuedEmail } from "../../email-delivery";
import { coachEmailIntent } from "../coach-reminders";
import { coachPlan, publication, publishedPost } from "./coach-fixture";
import { coachRecord } from "../coach-store";
const url = process.env.COACH_TEST_DATABASE_URL;
const owner = `coach_${randomUUID()}`,
  propertyId = `coach_page_${randomUUID()}`,
  id = randomUUID();
const now = new Date("2026-12-26T12:00:00Z");
let created = false;
const graph = vi.mocked(socialGraph);
const reply = async (path: string, params: Record<string, string>) =>
  params.fields
    ? {
        id: "5",
        owner: { id: "456" },
        media_type: "VIDEO",
        media_product_type: "REELS",
        timestamp: publishedPost.publishedAt,
        caption: "Synthetic test post",
        permalink: "https://www.instagram.com/p/5/",
        like_count: 20,
        comments_count: 20,
      }
    : {
        data: [
          {
            name: params.metric,
            period: "lifetime",
            values: [
              {
                value:
                  params.metric === "reach"
                    ? 1000
                    : params.metric === "total_interactions"
                      ? 40
                      : 10,
              },
            ],
          },
        ],
      };
describe.skipIf(!url)("Coach durable capture on PostgreSQL", () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (
      !["localhost", "127.0.0.1"].includes(parsed.hostname) ||
      process.env.DATABASE_URL !== url
    )
      throw Error("Explicit disposable localhost database required");
    await prisma.user.create({
      data: {
        id: owner,
        email: `${owner}@example.test`,
        emailVerified: now,
        trialEndsAt: new Date("2027-01-15"),
      },
    });
    created = true;
    await prisma.socialConnection.create({
      data: {
        id: owner,
        userId: owner,
        externalUserId: owner,
        displayName: "Synthetic connection",
        accessToken: "fake",
        tokenExpiresAt: new Date("2027-01-15"),
        scopes: "[]",
        properties: {
          create: {
            id: propertyId,
            pageId: "123",
            instagramId: "456",
            name: "Disposable Page",
            pageToken: "fake",
          },
        },
      },
    });
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    graph.mockReset();
    graph.mockImplementation(reply);
    send.mockReset();
    send.mockResolvedValue({ data: { id: "fake-provider-id" }, error: null });
    await prisma.performanceExperiment.deleteMany({ where: { userId: owner } });
    await prisma.emailDelivery.deleteMany({ where: { userId: owner } });
    await prisma.socialContentObservation.deleteMany({ where: { propertyId } });
    await prisma.socialProperty.update({
      where: { id: propertyId },
      data: { instagramId: "456" },
    });
    await prisma.socialConnection.update({
      where: { id: owner },
      data: { tokenExpiresAt: new Date("2027-01-15") },
    });
    await prisma.performanceExperiment.create({
      data: {
        id,
        userId: owner,
        propertyId,
        provider: "social",
        sourceKey: "coach:instagram:456",
        status: "running",
        planJson: JSON.stringify(coachPlan),
        outcomeJson: JSON.stringify(publication),
      },
    });
  });
  afterEach(() => vi.useRealTimers());
  afterAll(async () => {
    if (created) {
      await prisma.emailDelivery.deleteMany({ where: { userId: owner } });
      await prisma.user.delete({ where: { id: owner } });
    }
    await prisma.$disconnect();
  });
  it("claims one capture across concurrent ticks, preserves it, and deduplicates owner reminders", async () => {
    await Promise.all([runCoachCaptures(now), runCoachCaptures(now)]);
    const row = await prisma.performanceExperiment.findUniqueOrThrow({
      where: { id },
      include: { capture: true },
    });
    expect(row.capture?.state).toBe("captured");
    const post = capturedPost(coachRecord(row), row.capture!.capturedJson);
    expect(post?.metrics.interactions).toBe(40);
    expect(graph.mock.calls.filter(([, params]) => params.fields)).toHaveLength(
      1,
    );
    expect(await coachEmailIntent(id, now)).toBeNull(); // email off by default
    await prisma.coachCapture.update({
      where: { experimentId: id },
      data: { emailEnabled: true },
    });
    await Promise.all([queueCoachReminders(now), queueCoachReminders(now)]);
    const emails = await prisma.emailDelivery.findMany({
      where: { userId: owner },
    });
    expect(emails).toHaveLength(1);
    expect(emails[0].key).toBe(`coach:${id}:ready`);
    expect(JSON.parse(emails[0].payloadJson).to).toEqual([
      `${owner}@example.test`,
    ]);
    const notices = await coachNotifications(owner, now);
    expect(notices[0].title).toContain("ready");
    expect(await coachNotifications("other-owner", now)).toEqual([]);
    await prisma.coachCapture.update({
      where: { experimentId: id },
      data: { emailEnabled: false },
    });
    expect(await coachEmailIntent(id, now)).toBeNull();
    await runCoachCaptures(new Date("2026-12-28"));
    expect(
      (
        await prisma.coachCapture.findUniqueOrThrow({
          where: { experimentId: id },
        })
      ).capturedJson,
    ).toBe(row.capture?.capturedJson);
  });
  it("never requests metrics early and marks a missed window without inventing measurements", async () => {
    await runCoachCaptures(new Date("2026-12-25"));
    expect(graph).not.toHaveBeenCalled();
    await runCoachCaptures(new Date("2026-12-29"));
    expect(graph).not.toHaveBeenCalled();
    expect(
      await prisma.coachCapture.findUnique({ where: { experimentId: id } }),
    ).toMatchObject({ state: "missed", capturedJson: null });
  });
  it("retries rate limits and expired grants without collecting under the wrong source", async () => {
    graph.mockRejectedValue(new SocialGraphError("rate"));
    await runCoachCaptures(now);
    expect(
      await prisma.coachCapture.findUnique({ where: { experimentId: id } }),
    ).toMatchObject({
      state: "blocked",
      errorCode: "rate",
      capturedJson: null,
    });
    graph.mockImplementation(reply);
    await runCoachCaptures(new Date(now.getTime() + 3600000));
    expect(
      await prisma.coachCapture.findUnique({ where: { experimentId: id } }),
    ).toMatchObject({ state: "captured" });
  });
  it("rejects a foreign object returned by Meta", async () => {
    graph.mockImplementation(async (path, params) =>
      params.fields
        ? { ...(await reply(path, params)), owner: { id: "999" } }
        : reply(path, params),
    );
    await runCoachCaptures(now);
    expect(
      await prisma.coachCapture.findUnique({ where: { experimentId: id } }),
    ).toMatchObject({
      state: "blocked",
      capturedJson: null,
      errorCode: "source",
    });
  });
  it("a stop during the request cannot commit evidence or send a reminder", async () => {
    graph.mockImplementation(async (path, params) => {
      if (params.fields)
        await prisma.performanceExperiment.update({
          where: { id },
          data: { status: "stopped", version: { increment: 1 } },
        });
      return reply(path, params);
    });
    await runCoachCaptures(now);
    expect(
      (
        await prisma.coachCapture.findUniqueOrThrow({
          where: { experimentId: id },
        })
      ).capturedJson,
    ).toBeNull();
    expect(await coachEmailIntent(id, now)).toBeNull();
  });
  it("a reconnect during capture cannot save evidence for the replacement account", async () => {
    graph.mockImplementation(async (path, params) => {
      if (params.fields)
        await prisma.socialProperty.update({
          where: { id: propertyId },
          data: { instagramId: "999" },
        });
      return reply(path, params);
    });
    await runCoachCaptures(now);
    expect(
      (
        await prisma.coachCapture.findUniqueOrThrow({
          where: { experimentId: id },
        })
      ).capturedJson,
    ).toBeNull();
    expect(await coachNotifications(owner, now)).toEqual([]);
  });
  it("an expired connection is blocked and can recover while the window is open", async () => {
    await prisma.socialConnection.update({
      where: { id: owner },
      data: { tokenExpiresAt: new Date("2026-12-25") },
    });
    await runCoachCaptures(now);
    expect(graph).not.toHaveBeenCalled();
    expect(
      await prisma.coachCapture.findUnique({ where: { experimentId: id } }),
    ).toMatchObject({ errorCode: "expired", state: "blocked" });
  });
  it("pausing capture prevents provider requests, while stop and disconnect invalidate queued reminders", async () => {
    await runCoachCaptures(new Date("2026-12-25"));
    await prisma.coachCapture.update({
      where: { experimentId: id },
      data: { captureEnabled: false, emailEnabled: true },
    });
    await runCoachCaptures(now);
    expect(graph).not.toHaveBeenCalled();
    await queueCoachReminders(now);
    expect(await coachEmailIntent(id, now)).not.toBeNull();
    await prisma.performanceExperiment.update({
      where: { id },
      data: { status: "completed" },
    });
    expect(await coachEmailIntent(id, now)).toBeNull();
  });
  it("cancels a queued reminder before the provider is called after opt-out", async () => {
    await runCoachCaptures(now);
    await prisma.coachCapture.update({
      where: { experimentId: id },
      data: { emailEnabled: true },
    });
    await queueCoachReminders(now);
    await prisma.coachCapture.update({
      where: { experimentId: id },
      data: { emailEnabled: false },
    });
    expect(await deliverQueuedEmail(`coach:${id}:ready`, now)).toMatchObject({
      cancelled: true,
    });
    expect(send).not.toHaveBeenCalled();
  });
  it("uses the durable email intent and provider idempotency for delivery retries", async () => {
    vi.stubEnv("RESEND_API_KEY", "synthetic-test-key");
    try {
      await runCoachCaptures(now);
      await prisma.coachCapture.update({
        where: { experimentId: id },
        data: { emailEnabled: true },
      });
      await queueCoachReminders(now);
      expect(await deliverQueuedEmail(`coach:${id}:ready`, now)).toMatchObject({
        accepted: true,
      });
      expect(await deliverQueuedEmail(`coach:${id}:ready`, now)).toMatchObject({
        accepted: true,
        alreadyAccepted: true,
      });
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("retains a manual measurement before a later refresh can replace it", async () => {
    const { socialVersion } = await import("../service");
    const property = await prisma.socialProperty.findUniqueOrThrow({
      where: { id: propertyId },
      include: { connection: { include: { user: true } } },
    });
    await prisma.socialContentObservation.create({
      data: {
        propertyId,
        platform: "instagram",
        externalId: "5",
        payload: JSON.stringify({
          sourceVersion: socialVersion(property),
          item: publishedPost,
        }),
      },
    });
    await runCoachCaptures(now);
    expect(graph).not.toHaveBeenCalled();
    expect(
      await prisma.coachCapture.findUnique({ where: { experimentId: id } }),
    ).toMatchObject({ state: "captured" });
  });
});
