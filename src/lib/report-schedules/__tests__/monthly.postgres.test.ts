import { randomUUID } from "node:crypto";
import JSZip from "jszip";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { prisma } from "../../prisma";
import { website, search } from "../../performance-reports/__tests__/fixtures";
import { reportApprovalDigest } from "../approval";
import { saveMonthlySchedule, toggleMonthlySchedule } from "../monthly-config";
import { monthlySetupSchema } from "../calendar";
import type { MonthlySources } from "../monthly-settings";
import {
  enqueueDueSchedules,
  processScheduledRun,
  testScheduleSource,
  approveScheduledDraft,
  sendApprovedDraft,
} from "../service";

const io = vi.hoisted(() => ({
  ga: vi.fn(),
  gsc: vi.fn(),
  meta: vi.fn(),
  storage: vi.fn(),
  archive: vi.fn(),
  notice: vi.fn(),
}));
vi.mock("../../ga4-api", () => ({
  refreshGa4AccessToken: async () => ({ access_token: "fake" }),
}));
vi.mock("../../website-dashboard/fetch", () => ({
  fetchWebsiteSnapshot: io.ga,
}));
vi.mock("../../search-console/service", () => ({
  gscAccess: async () => "fake",
  fetchGscSnapshot: io.gsc,
}));
vi.mock("../../storage", () => ({ saveReportFile: io.storage }));
vi.mock("../../email-delivery", () => ({
  queueEmail: io.notice,
  deliverQueuedEmail: async () => ({ accepted: true }),
}));
vi.mock("../../report-archives/queue", () => ({
  queueArchivedScheduledEmail: io.archive,
}));
vi.mock("../../meta-api", () => ({
  ensureFreshMetaAccessToken: async () => ({
    accessToken: "fake",
    refreshed: false,
  }),
  fetchMetaAdAccountMetadata: async () => ({
    currency: "USD",
    timezone_name: "UTC",
  }),
}));
vi.mock("../../meta-token-storage", () => ({ decryptMetaToken: () => "fake" }));
vi.mock("../../nre/meta-api-sync", () => ({ fetchMetaReportCsv: io.meta }));
vi.mock(
  "../../nre/meta-api-sync/fetch-campaign-period-reach",
  async (original) => ({
    ...(await original<
      typeof import("../../nre/meta-api-sync/fetch-campaign-period-reach")
    >()),
    fetchMetaCampaignPeriodReachMaps: async () => ({ byRangeKey: {} }),
  }),
);

const url = process.env.REPORTING_DESK_TEST_DATABASE_URL;
const currentPeriod = { startIso: "2024-02-01", endIso: "2024-02-29" };
const periods = {
  currentPeriod,
  previousPeriod: { startIso: "2024-01-03", endIso: "2024-01-31" },
  days: 29,
  trend: [],
};
const ga = { ga4PropertyId: "123" },
  gsc = { gscSiteUrl: search.siteUrl },
  meta = { metaAdAccountId: "act_1122" };
const web = { ...website, ...periods, rangeMode: "custom" };
const searchData = { ...search, ...periods, rangeKey: "2024-02-01:2024-02-29" };
const owner = "monthly_" + randomUUID(),
  clientId = "client_" + randomUUID(),
  email = owner + "@example.test";
const asOf = new Date("2024-03-05T10:00:00Z");
let created = false;
function input(monthly: MonthlySources, monthDay = 5) {
  return monthlySetupSchema.parse({
    action: "saveMonthly",
    requestId: randomUUID(),
    reviewed: true,
    settings: {
      cadence: "MONTHLY",
      reportType: "MONTHLY",
      timezone: "UTC",
      time: "09:00",
      monthDay,
      monthly,
      recipients: ["reviewer@example.test"],
    },
  });
}
async function queue(sources: MonthlySources, day = 5) {
  const submitted = input(sources, day);
  const saved = await saveMonthlySchedule(clientId, owner, submitted);
  expect(saved.settingsJson).not.toContain("not-a-token");
  expect((await saveMonthlySchedule(clientId, owner, submitted)).id).toBe(
    saved.id,
  );
  const nextRunAt = new Date(Date.UTC(2024, 2, day, 9));
  await prisma.reportSchedule.update({
    where: { id: saved.id },
    data: { nextRunAt },
  });
  await enqueueDueSchedules(asOf);
  await enqueueDueSchedules(asOf);
  const runs = await prisma.scheduledReportRun.findMany({
    where: { scheduleId: saved.id },
  });
  expect(runs).toHaveLength(1);
  expect(runs[0].dueAt).toEqual(nextRunAt);
  return runs[0];
}
const read = (id: string) =>
  prisma.scheduledReportRun.findUniqueOrThrow({
    where: { id },
    include: { report: true },
  });
describe.skipIf(!url)(
  "monthly calendar to approval with isolated PostgreSQL and simulated external services",
  () => {
    beforeAll(async () => {
      if (
        !["localhost", "127.0.0.1"].includes(new URL(url!).hostname) ||
        process.env.DATABASE_URL !== url
      )
        throw Error("Disposable local database required");
      await prisma.user.create({
        data: {
          id: owner,
          email,
          emailVerified: new Date(),
          ga4Enabled: true,
          ga4RefreshToken: "not-a-token",
          gscEnabled: true,
          gscRefreshToken: "not-a-token",
          metaAdsEnabled: true,
          metaAccessToken: "not-a-token",
          metaConnectedUserId: "test",
          clients: {
            create: {
              id: clientId,
              accountName: "Example",
              timezone: "UTC",
              currency: "USD",
              ...ga,
              ...gsc,
              ...meta,
            },
          },
        },
      });
      created = true;
      io.ga.mockResolvedValue(web);
      io.gsc.mockResolvedValue(searchData);
      io.meta.mockResolvedValue({
        rowCount: 2,
        csvText:
          "Campaign name,Day,Amount spent (USD),Results,Result type,Impressions,Clicks (all),Link clicks\nHidden campaign,2024-02-01,200,9,On-Facebook leads,900,30,15\nHidden campaign,2024-02-29,64.82,2,On-Facebook leads,156,10,5",
      });
      io.storage.mockImplementation(async (id: string) => "private/" + id);
    });
    afterAll(async () => {
      if (created) await prisma.user.delete({ where: { id: owner } });
      await prisma.$disconnect();
    });
    it.each([
      ["GA4", ga],
      ["SEARCH_CONSOLE", gsc],
      ["UNIFIED", { ...ga, ...gsc }],
      ["UNIFIED", { ...ga, ...gsc, ...meta }],
    ] as const)(
      "prepares one private %s PowerPoint and separates approval from sending",
      async (platform, sources) => {
        const run = await queue(sources);
        const count = await prisma.report.count({ where: { clientId } });
        const check = await testScheduleSource(
          owner,
          clientId,
          run.scheduleId,
          "2024-03-05",
          asOf,
        );
        expect(check.period).toMatchObject(currentPeriod);
        expect(await prisma.report.count({ where: { clientId } })).toBe(count);
        io.notice.mockClear();
        io.archive.mockClear();
        io.storage.mockClear();
        await Promise.all([
          processScheduledRun(run.id),
          processScheduledRun(run.id),
        ]);
        const ready = await read(run.id);
        expect(ready.status, ready.error ?? "draft").toBe("READY");
        expect(ready.report).toMatchObject({
          platform,
          requiresApproval: true,
          shareToken: null,
          approvedAt: null,
          status: "COMPLETE",
        });
        const report = ready.report!;
        expect(JSON.parse(report.summaryJson!).current).toEqual(currentPeriod);
        expect(report.summaryJson).not.toMatch(
          /Hidden campaign|Client & product|not-a-token/,
        );
        if (platform === "UNIFIED")
          expect(report.summaryJson).not.toContain("/landing");
        expect(io.storage).toHaveBeenCalledTimes(1);
        const zip = await JSZip.loadAsync(io.storage.mock.calls[0][1]);
        const slides = await Promise.all(
          zip
            .file(/^ppt\/slides\/slide\d+\.xml$/)
            .map((file) => file.async("string")),
        );
        expect(slides.length).toBeGreaterThan(1);
        const text = slides.join(" ");
        if ("ga4PropertyId" in sources) expect(text).toContain(">27<");
        if ("gscSiteUrl" in sources) expect(text).toContain(">100<");
        if ("metaAdAccountId" in sources) expect(text).toContain("264.82");
        expect(io.notice).toHaveBeenCalledWith(
          expect.objectContaining({
            payload: expect.objectContaining({ to: [email] }),
          }),
        );
        await expect(sendApprovedDraft(run.id, owner)).rejects.toThrow(
          /approve/,
        );
        await expect(
          approveScheduledDraft(run.id, owner, "obsolete"),
        ).rejects.toThrow(/changed/);
        await approveScheduledDraft(
          run.id,
          owner,
          reportApprovalDigest(report),
        );
        expect(io.archive).not.toHaveBeenCalled();
        await sendApprovedDraft(run.id, owner);
        await sendApprovedDraft(run.id, owner);
        expect(io.archive).toHaveBeenCalledTimes(1);
        const message = io.archive.mock.calls[0][0].payload("fake");
        expect(message.to).toEqual(["reviewer@example.test"]);
        expect(message.subject).toContain("2024");
        expect((await read(run.id)).status).toBe("SENT");
      },
      20000,
    );
    it("does not send or create a partial draft when a selected source is empty", async () => {
      const run = await queue({ ...ga, ...gsc }, 3);
      io.gsc.mockResolvedValueOnce({
        ...searchData,
        empty: true,
        current: { clicks: 0, impressions: 0, ctr: 0, position: 0 },
        queries: [],
        pages: [],
        countries: [],
        devices: [],
      });
      await processScheduledRun(run.id);
      expect(await read(run.id)).toMatchObject({
        status: "FAILED",
        report: null,
        error: expect.stringContaining("Search Console"),
      });
    });
    it("keeps the original period on transient failure and spends no credit on the failed fetch", async () => {
      const run = await queue(ga, 2);
      io.ga.mockRejectedValueOnce(new Error("sensitive message"));
      await processScheduledRun(run.id);
      const waiting = await read(run.id);
      expect(waiting).toMatchObject({
        status: "PENDING",
        attempts: 1,
        report: null,
      });
      expect(waiting.error).not.toContain("sensitive");
      await prisma.scheduledReportRun.update({
        where: { id: run.id },
        data: { leaseUntil: null },
      });
      await processScheduledRun(run.id);
      expect(await read(run.id)).toMatchObject({
        status: "READY",
        attempts: 2,
      });
      expect(io.ga.mock.calls.at(-1)![2]).toEqual(currentPeriod);
    }, 20000);
    it("waits for delayed Search Console data without using a retry, then respects a pause", async () => {
      const run = await queue(gsc, 1);
      const future = new Date(Date.UTC(new Date().getUTCFullYear() + 1, 2, 1));
      await prisma.scheduledReportRun.update({
        where: { id: run.id },
        data: { dueAt: future },
      });
      io.gsc.mockClear();
      await processScheduledRun(run.id);
      expect(await read(run.id)).toMatchObject({
        attempts: 0,
        status: "PENDING",
        report: null,
        leaseUntil: expect.any(Date),
      });
      await toggleMonthlySchedule(clientId, owner, run.scheduleId, false);
      await prisma.scheduledReportRun.update({
        where: { id: run.id },
        data: { leaseUntil: null },
      });
      await processScheduledRun(run.id);
      expect(await read(run.id)).toMatchObject({
        status: "SKIPPED",
        report: null,
      });
      expect(io.gsc).not.toHaveBeenCalled();
    });
    it("rejects stale edits and discards work queued with earlier recipients", async () => {
      const run = await queue(gsc, 4);
      const edit = { ...input(gsc, 4), scheduleId: run.scheduleId };
      edit.settings.recipients = ["replacement@example.test"];
      const old = await prisma.reportSchedule.findUniqueOrThrow({
        where: { id: run.scheduleId },
      });
      await expect(saveMonthlySchedule(clientId, owner, edit)).rejects.toThrow(
        /changed/,
      );
      await saveMonthlySchedule(clientId, owner, {
        ...edit,
        expectedUpdatedAt: old.updatedAt.toISOString(),
      });
      io.gsc.mockClear();
      await processScheduledRun(run.id);
      expect(await read(run.id)).toMatchObject({
        status: "FAILED",
        report: null,
      });
      expect(io.gsc).not.toHaveBeenCalled();
    });
    it("invalidates queued work on a changed grant and still allows pausing", async () => {
      const run = await queue(ga, 4);
      await prisma.user.update({
        where: { id: owner },
        data: { ga4RefreshToken: "replaced" },
      });
      io.ga.mockClear();
      await processScheduledRun(run.id);
      expect(await read(run.id)).toMatchObject({
        status: "FAILED",
        report: null,
      });
      expect(io.ga).not.toHaveBeenCalled();
      await toggleMonthlySchedule(clientId, owner, run.scheduleId, false);
      await expect(
        toggleMonthlySchedule(clientId, owner, run.scheduleId, true),
      ).rejects.toThrow(/changed/);
      await expect(
        saveMonthlySchedule(clientId, "different", input(ga)),
      ).rejects.toThrow(/not found/);
      await expect(
        saveMonthlySchedule(clientId, owner, input({ ga4PropertyId: "999" })),
      ).rejects.toThrow(/property/);
    });
  },
);
