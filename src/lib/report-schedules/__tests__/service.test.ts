import { fetchMetaAdAccountMetadata } from "../../meta-api";
import { beforeEach, describe, it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  db: {
    scheduledReportRun: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      upsert: vi.fn(),
    },
    report: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
    },
    reportSchedule: {
      findFirst: vi.fn(),
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      upsert: vi.fn(),
    },
    client: { findFirst: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
    reportReminder: {
      findUnique: vi.fn().mockResolvedValue(null),
      updateMany: vi.fn(),
    },
    user: { update: vi.fn() },
    emailDelivery: { findUnique: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
  fetch: vi.fn(),
  build: vi.fn(),
  verify: vi.fn(),
  capacity: vi.fn(),
  dispatch: vi.fn(),
  queue: vi.fn(),
  deliver: vi.fn(),
  health: vi.fn(),
  source: vi.fn(),
}));
vi.mock("../../prisma", () => ({ prisma: mocks.db }));
vi.mock("../../subscription", () => ({
  getSubscriptionStatus: () => ({ isBlocked: false }),
}));
vi.mock("../health", () => ({ schedulerHealth: mocks.health }));
vi.mock("../../meta-api", () => ({
  ensureFreshMetaAccessToken: vi
    .fn()
    .mockResolvedValue({ accessToken: "fresh" }),
  fetchMetaAdAccountMetadata: vi
    .fn()
    .mockResolvedValue({ currency: "USD", timezone_name: "UTC" }),
}));
vi.mock(
  "../../nre/meta-api-sync/fetch-campaign-period-reach",
  async (original) => ({
    ...(await original<
      typeof import("../../nre/meta-api-sync/fetch-campaign-period-reach")
    >()),
    fetchMetaCampaignPeriodReachMaps: vi
      .fn()
      .mockResolvedValue({ byRangeKey: {} }),
  }),
);
vi.mock("../../meta-token-storage", () => ({
  decryptMetaToken: () => "token",
  encryptMetaToken: () => "encrypted",
}));
vi.mock("../../nre/meta-api-sync", () => ({ fetchMetaReportCsv: mocks.fetch }));
vi.mock("../../nre/report-engine/build-standard-from-wizard", () => ({
  buildStandardReportForWizard: mocks.build,
}));
vi.mock("../../nre/wizard-csv-verification", () => ({
  verifyStandardWizardReportAgainstCsv: mocks.verify,
}));
vi.mock("../../report-capacity", () => ({
  createReportWithinCapacity: mocks.capacity,
}));
vi.mock("../../nre/dispatch-report-generation-job", () => ({
  dispatchReportGenerationJob: mocks.dispatch,
}));
vi.mock("../../nre/wizard-upload-session", () => ({
  loadWizardUploadSession: mocks.source,
  saveWizardUploadSession: vi.fn().mockResolvedValue("source"),
  hashUploadBuffer: () => "hash",
}));
vi.mock("../../report-archives/queue",()=>({queueArchivedScheduledEmail:mocks.queue}));
vi.mock("../../email-delivery", () => ({
  queueEmail: mocks.queue,
  deliverQueuedEmail: mocks.deliver,
}));
import {
  processScheduledRun,
  testScheduleSource,
  approveScheduledDraft,
  sendApprovedDraft,
  skipScheduledDraft,
  createManualDraft,
  saveReportSchedule,
  saveAutomationSchedule,
  saveWizardSchedule,
  enqueueDueSchedules,
} from "../service";
import { reportApprovalDigest } from "../approval";
const settings = {
  cadence: "WEEKLY",
  weekday: 1,
  monthDay: 1,
  time: "09:00",
  timezone: "UTC",
  campaignNames: [],
  showBudget: false,
  recipients: ["client@example.com"],
};
const client = {
  id: "client",
  userId: "owner",
  accountName: "Test",
  currency: "USD",
  timezone: "UTC",
  metaAdAccountId: "account",
  user: {
    id: "owner",
    email: "owner@example.com",
    emailVerified: new Date(),
    metaAdsEnabled: true,
    metaAccessToken: "secret",
  },
};
const report = {
  id: "report",
  clientId: "client",
  scheduleRunId: "run",
  requiresApproval: true,
  status: "COMPLETE",
  approvedAt: new Date(),
  summaryJson: "{}",
  filePath: "deck",
  shareToken: "share",
  displayName: "Weekly",
  fileName: "deck.pptx",
};
const run = {
  id: "run",
  scheduleId: "schedule",
  manual: true,
  status: "PENDING",
  attempts: 0,
  dueAt: new Date("2026-11-23T09:00Z"),
  settingsJson: JSON.stringify({
    settings,
    accountId: "account",
    currency: "USD",
    timezone: "UTC",
  }),
  report: null as typeof report | null,
  approvalDigest: null as string | null,
  schedule: {
    id: "schedule",
    clientId: "client",
    cadence: "WEEKLY",
    nextRunAt: new Date("2026-11-23T09:00Z"),
    enabled: true,
    client,
    settingsJson: JSON.stringify(settings),
    accountId: "account",
    currency: "USD",
    timezone: "UTC",
  },
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.db.$transaction.mockImplementation((fn) => fn(mocks.db));
  mocks.db.scheduledReportRun.findUnique.mockImplementation(async () => run);
  mocks.db.scheduledReportRun.updateMany.mockResolvedValue({ count: 1 });
  mocks.db.scheduledReportRun.count.mockResolvedValue(0);
  mocks.db.report.findUnique.mockResolvedValue(null);
  mocks.db.report.updateMany.mockResolvedValue({ count: 1 });
  mocks.db.reportSchedule.findUnique.mockImplementation(async ({ where }) => where.id === "schedule" ? run.schedule : null);
  mocks.db.reportSchedule.create.mockImplementation(async ({ data }) => data);
  mocks.db.client.findUnique.mockResolvedValue(client);
  mocks.health.mockResolvedValue({ healthy: false });
  mocks.deliver.mockResolvedValue({ accepted: true });
  mocks.capacity.mockResolvedValue(report);
  mocks.fetch.mockResolvedValue({
    rowCount: 1,
    csvText:
      "Campaign name,Reporting starts,Reporting ends,Amount spent (USD),Impressions\nCampaign,2026-10-24,2026-10-24,10,100\nCampaign,2026-11-22,2026-11-22,10,100",
    campaignPeriodReachMaps: {},
  });
  mocks.build.mockResolvedValue({ data: {} });
  mocks.verify.mockReturnValue({ status: "ok" });
});
describe("read-only schedule checks",()=>{
  it("simulates a previous occurrence, without creating or sending a report",async()=>{
    mocks.db.reportSchedule.findFirst.mockResolvedValue(run.schedule);
    mocks.build.mockResolvedValue({data:{campaignSlides:[{dynamicMetrics:[null,{label:"Spend",value:"$10"},{label:"CPL",value:"—"}]}]}});
    const result=await testScheduleSource("owner","client","schedule","2026-11-23",new Date("2026-12-26"));
    expect(result).toMatchObject({period:{startIso:"2026-11-16",endIso:"2026-11-22"},campaigns:["Campaign"],rows:1,missing:["CPL"]});
    expect(JSON.stringify(result)).not.toMatch(/secret|@example|csvText/);
    expect(mocks.db.reportSchedule.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:{id:"schedule",clientId:"client",client:{userId:"owner"}}}));
    for(const fn of [mocks.capacity,mocks.queue,mocks.deliver,mocks.db.scheduledReportRun.create,mocks.db.scheduledReportRun.updateMany,mocks.db.reportSchedule.update])expect(fn).not.toHaveBeenCalled();
  });
  it("rejects other owners, changed accounts and future runs before reading Meta",async()=>{
    mocks.db.reportSchedule.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({...run.schedule,accountId:"changed"}).mockResolvedValueOnce(run.schedule);
    for(const status of [404,409,400])await expect(testScheduleSource("owner","client","schedule","2027-01-01",new Date("2026-12-26"))).rejects.toMatchObject({status});
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
describe("scheduled draft lifecycle", () => {
  it("requires verified ownership for approval", async () => {
    await expect(
      approveScheduledDraft("run", "intruder", "hash"),
    ).rejects.toMatchObject({ status: 404 });
    expect(mocks.db.report.updateMany).not.toHaveBeenCalled();
  });
  it("rejects a stale reviewed version", async () => {
    mocks.db.scheduledReportRun.findUnique.mockResolvedValue({
      ...run,
      status: "READY",
      report,
    });
    await expect(
      approveScheduledDraft("run", "owner", "stale"),
    ).rejects.toMatchObject({ status: 409 });
    expect(mocks.db.report.updateMany).not.toHaveBeenCalled();
  });
  it("records approval of the exact reviewed version", async () => {
    mocks.db.scheduledReportRun.findUnique.mockResolvedValue({
      ...run,
      status: "READY",
      report,
    });
    await approveScheduledDraft("run", "owner", reportApprovalDigest(report));
    expect(mocks.db.scheduledReportRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "APPROVED",
          approvedById: "owner",
        }),
      }),
    );
  });
  it("cannot send before approval", async () => {
    await expect(sendApprovedDraft("run", "owner")).rejects.toMatchObject({
      status: 409,
    });
    expect(mocks.queue).not.toHaveBeenCalled();
  });
  it("does not send an accepted run again", async () => {
    mocks.db.scheduledReportRun.findUnique.mockResolvedValue({
      ...run,
      status: "SENT",
      report,
    });
    expect(await sendApprovedDraft("run", "owner")).toEqual({
      accepted: true,
      alreadyAccepted: true,
    });
    expect(mocks.queue).not.toHaveBeenCalled();
  });
  it("uses one immutable delivery key and frozen recipients", async () => {
    mocks.db.scheduledReportRun.findUnique.mockResolvedValue({
      ...run,
      status: "SENDING",
      report,
      approvalDigest: reportApprovalDigest(report),
    });
    await sendApprovedDraft("run", "owner");
    await sendApprovedDraft("run", "owner");
    expect(mocks.queue).toHaveBeenCalledTimes(2);
    for (const [args] of mocks.queue.mock.calls) {
      expect(args.key).toBe("scheduled-client:run");
      expect((typeof args.payload === "function"?args.payload("preserved-token"):args.payload).to).toEqual(settings.recipients);
    }
    expect(mocks.db.scheduledReportRun.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "SENT" }),
      }),
    );
  });
  it.each(["SENDING", "SENT", "REVIEW"])(
    "cannot skip delivery in state %s",
    async (status) => {
      mocks.db.scheduledReportRun.findUnique.mockResolvedValue({
        ...run,
        status,
        report,
      });
      await expect(skipScheduledDraft("run", "owner")).rejects.toMatchObject({
        status: 409,
      });
      expect(mocks.db.report.update).not.toHaveBeenCalled();
    },
  );
  it("revokes public approval when skipping a draft", async () => {
    mocks.db.scheduledReportRun.findUnique.mockResolvedValue({
      ...run,
      status: "APPROVED",
      report,
    });
    await skipScheduledDraft("run", "owner");
    expect(mocks.db.report.update).toHaveBeenCalledWith({
      where: { id: "report" },
      data: { approvedAt: null },
    });
  });
  it("prevents duplicate in-progress manual preparations", async () => {
    mocks.db.scheduledReportRun.count.mockResolvedValue(1);
    await expect(createManualDraft("schedule", "owner")).rejects.toMatchObject({
      status: 429,
    });
    expect(mocks.db.scheduledReportRun.create).not.toHaveBeenCalled();
  });
  it("requires scheduler heartbeat before enabling automation", async () => {
    await expect(
      saveReportSchedule("client", "owner", settings, true),
    ).rejects.toMatchObject({ status: 503 });
    expect(mocks.db.reportSchedule.upsert).not.toHaveBeenCalled();
  });
  it("saves paused schedules without an external scheduler", async () => {
    await saveReportSchedule("client", "owner", settings, false);
    expect(mocks.db.reportSchedule.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          enabled: false,
          accountId: "account",
        }),
      }),
    );
  });
  it("builds from fresh verified Meta data using the regular capacity gate", async () => {
    await processScheduledRun("run");
    expect(mocks.fetch).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: "fresh",
        adAccountId: "account",
        requireDirectResultEvidence: true,
        now: run.dueAt,
      }),
    );
    expect(mocks.verify).toHaveBeenCalled();
    expect(mocks.capacity).toHaveBeenCalledWith(
      "owner",
      expect.objectContaining({
        data: expect.objectContaining({
          requiresApproval: true,
          scheduleRunId: "run",
          id: "scheduled_run",
        }),
      }),
    );
    expect(mocks.queue).not.toHaveBeenCalled();
  });
  it("fails closed on reconciliation failure", async () => {
    mocks.verify.mockReturnValue({ status: "error" });
    await processScheduledRun("run");
    expect(mocks.capacity).not.toHaveBeenCalled();
    expect(mocks.db.scheduledReportRun.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "FAILED" }),
      }),
    );
  });
  it("never turns an empty Meta response into a zero report", async () => {
    mocks.fetch.mockResolvedValue({ rowCount: 0 });
    await processScheduledRun("run");
    expect(mocks.build).not.toHaveBeenCalled();
    expect(mocks.capacity).not.toHaveBeenCalled();
  });
  it("does not refetch or reserve a second credit for an existing job", async () => {
    mocks.db.scheduledReportRun.findUnique.mockResolvedValue({
      ...run,
      report: { ...report, status: "GENERATING" },
    });
    await processScheduledRun("run");
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.capacity).not.toHaveBeenCalled();
    expect(mocks.dispatch).toHaveBeenCalledWith("report");
  });
  it("does not restart skipped drafts", async () => {
    mocks.db.scheduledReportRun.findUnique.mockResolvedValue({
      ...run,
      status: "SKIPPED",
      report,
    });
    await processScheduledRun("run");
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(mocks.db.scheduledReportRun.updateMany).not.toHaveBeenCalled();
  });
  it("completes workers only through conditional state updates", async () => {
    mocks.db.scheduledReportRun.findUnique.mockResolvedValue({
      ...run,
      status: "GENERATING",
      report,
    });
    await processScheduledRun("run");
    expect(mocks.db.scheduledReportRun.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { in: ["PENDING", "PREPARING", "GENERATING"] },
        }),
        data: expect.objectContaining({ status: "READY" }),
      }),
    );
  });
  it("does not enqueue missed weeks in a burst", async () => {
    mocks.db.reportSchedule.findMany.mockResolvedValue([
      { ...run.schedule, nextRunAt: new Date("2026-11-02T09:00Z") },
    ]);
    await enqueueDueSchedules(new Date("2026-11-24T12:00Z"));
    expect(mocks.db.scheduledReportRun.upsert).toHaveBeenCalledTimes(1);
    expect(mocks.db.scheduledReportRun.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          dueAt: new Date("2026-11-23T09:00Z"),
        }),
      }),
    );
  });
});

it("requests unique reach for the due period rather than today's window", async () => {
  const { fetchMetaCampaignPeriodReachMaps } =
    await import("../../nre/meta-api-sync/fetch-campaign-period-reach");
  await processScheduledRun("run");
  expect(fetchMetaCampaignPeriodReachMaps).toHaveBeenCalledWith(
    expect.objectContaining({
      ranges: expect.arrayContaining([
        { startIso: "2026-11-16", endIso: "2026-11-22" },
      ]),
    }),
  );
});

it.each(["DAILY", "FORTNIGHTLY"] as const)(
  "prepares %s using the verified daily-table worker and matching source window",
  async (cadence) => {
    const scheduledSettings = {
      ...settings,
      cadence,
      ...(cadence === "FORTNIGHTLY" ? { anchorDate: "2026-11-23" } : {}),
    };
    mocks.db.scheduledReportRun.findUnique.mockResolvedValue({
      ...run,
      settingsJson: JSON.stringify({
        settings: scheduledSettings,
        accountId: "account",
        currency: "USD",
        timezone: "UTC",
      }),
    });
    mocks.fetch.mockResolvedValue({
      rowCount: 1,
      csvText:
        "Campaign name,Day,Amount spent (USD),Results,Result type,Impressions,Clicks (all),Link clicks\nCampaign,2026-11-22,50,5,On-Facebook leads,1000,30,20",
    });
    await processScheduledRun("run");
    expect(mocks.fetch).toHaveBeenCalledWith(
      expect.objectContaining({
        sinceIso: cadence === "DAILY" ? "2026-11-22" : "2026-11-09",
        untilIso: "2026-11-22",
      }),
    );
    expect(mocks.build).not.toHaveBeenCalled();
    expect(mocks.capacity).toHaveBeenCalledWith(
      "owner",
      expect.objectContaining({
        data: expect.objectContaining({
          reportType: "DAY_BREAKDOWN",
          requiresApproval: true,
          weekStart: cadence === "DAILY" ? "2026-11-22" : "2026-11-09",
          weekEnd: "2026-11-22",
        }),
      }),
    );
    const created = mocks.capacity.mock.calls[0][1].data;
    const payload = JSON.parse(created.jobPayload);
    expect(payload.kind).toBe("DAY_BREAKDOWN");
    expect(created.shareToken).toBeNull();
    expect(payload.shareToken).toBe(created.shareToken);
    expect(payload.dayBreakdownData.dateRange.endIso).toBe("2026-11-22");
    expect(payload.reportTitle).toContain(
      cadence === "DAILY" ? "Daily" : "Fortnightly",
    );
    expect(mocks.queue).not.toHaveBeenCalled();
  },
);
it("does not reserve a credit when a daily source contains out-of-period rows", async () => {
  mocks.db.scheduledReportRun.findUnique.mockResolvedValue({
    ...run,
    settingsJson: JSON.stringify({
      settings: { ...settings, cadence: "DAILY" },
      accountId: "account",
      currency: "USD",
      timezone: "UTC",
    }),
  });
  await processScheduledRun("run");
  expect(mocks.capacity).not.toHaveBeenCalled();
  expect(mocks.db.scheduledReportRun.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ status: "FAILED" }),
    }),
  );
});

it("builds a scheduled draft when Meta returns an equivalent timezone alias", async () => {
  vi.mocked(fetchMetaAdAccountMetadata).mockResolvedValueOnce({
    id: "act_account",
    currency: "USD",
    timezone_name: "Etc/UTC",
  });
  await processScheduledRun("run");
  expect(mocks.fetch).toHaveBeenCalled();
  expect(mocks.capacity).toHaveBeenCalled();
});

const wizardOptions = {
  selectedAdSets: ["Campaign Ad set"],
  selectedMetrics: [
    {
      key: "spend",
      label: "Amount spent",
      format: "currency" as const,
      csvName: "Amount spent",
    },
  ],
  campaignObjectives: {
    campaign: { resultLabel: "LEADS", costLabel: "Cost per lead" },
  },
  campaignMetricOverrides: { campaign: ["spend"] },
  csvAlignResults: true,
};
it("requires a complete owned sample and explicit configuration before automation activation", async () => {
  const config = { ...settings, campaignNames: ["Campaign"], wizardOptions };
  mocks.db.report.findFirst.mockResolvedValue(null);
  await expect(
    saveAutomationSchedule("client", "owner", config, "foreign"),
  ).rejects.toMatchObject({ status: 400 });
  expect(mocks.db.reportSchedule.upsert).not.toHaveBeenCalled();
  mocks.db.report.findFirst.mockResolvedValue({ id: "sample" });
  mocks.health.mockResolvedValue({ healthy: true });
  await saveAutomationSchedule("client", "owner", config, "sample");
  expect(mocks.db.report.findFirst).toHaveBeenLastCalledWith(
    expect.objectContaining({
      where: {
        id: "sample",
        clientId: "client",
        client: { userId: "owner" },
        status: "COMPLETE",
        platform: "META",
        filePath: { not: null },
        requiresApproval: true,
        reportType: "WEEKLY",
      },
    }),
  );
  expect(
    JSON.parse(
      mocks.db.reportSchedule.upsert.mock.calls[0][0].create.settingsJson,
    ).wizardOptions,
  ).toEqual(wizardOptions);
  expect(mocks.deliver).not.toHaveBeenCalled();
});
it("keeps weekly and monthly automation independent and rejects incomplete setup", async () => {
  mocks.db.report.findFirst.mockResolvedValue({ id: "sample" });
  mocks.health.mockResolvedValue({ healthy: true });
  for (const cadence of ["WEEKLY", "MONTHLY"])
    await saveAutomationSchedule(
      "client",
      "owner",
      { ...settings, cadence, campaignNames: ["Campaign"], wizardOptions },
      "sample",
    );
  expect(
    mocks.db.reportSchedule.upsert.mock.calls.map(
      ([args]) => args.where.clientId_cadence.cadence,
    ),
  ).toEqual(["WEEKLY", "MONTHLY"]);
  await expect(
    saveAutomationSchedule(
      "client",
      "owner",
      { ...settings, campaignNames: ["Campaign"] },
      "sample",
    ),
  ).rejects.toThrow("Complete the campaigns");
});
it("passes frozen campaign objectives, metrics and ad sets to both report generation and source verification", async () => {
  const design = {kind:"agency" as const,id:"approved-design"};
  const config = { ...settings, campaignNames: ["Campaign"], wizardOptions: {...wizardOptions, reportDesign:design} };
  const current = {
    ...run,
    settingsJson: JSON.stringify({
      settings: config,
      accountId: "account",
      currency: "USD",
      timezone: "UTC",
    }),
    schedule: { ...run.schedule, settingsJson: JSON.stringify(config) },
  };
  mocks.db.scheduledReportRun.findUnique.mockResolvedValue(current);
  mocks.db.reportSchedule.findUnique.mockResolvedValue(current.schedule);
  await processScheduledRun("run");
  expect(mocks.build).toHaveBeenCalled();
  expect(mocks.capacity.mock.calls[0][1].design).toEqual(design);
  const form = mocks.build.mock.calls[0][0].formData as FormData;
  expect(JSON.parse(form.get("campaignObjectives") as string)).toEqual(
    wizardOptions.campaignObjectives,
  );
  expect(JSON.parse(form.get("campaignMetricOverrides") as string)).toEqual(
    wizardOptions.campaignMetricOverrides,
  );
  expect(JSON.parse(form.get("selectedAdSets") as string)).toEqual(
    wizardOptions.selectedAdSets,
  );
  expect(mocks.verify.mock.calls[0][0].formData).toBe(form);
  expect(mocks.deliver).not.toHaveBeenCalled();
});

it("saves a reviewed API setup while service is offline, but rejects CSV and rebound sources",async()=>{
  mocks.db.reportSchedule.findUnique.mockResolvedValue(null);
  mocks.db.client.findFirst.mockResolvedValue(client);
  mocks.source.mockResolvedValue({platform:"META",metaAdAccountId:"account",rows:[{campaign_name:"Campaign"}]});
  const config={...settings,anchorDate:"2099-01-02",intervalDays:3,reportDays:7,reportType:"WEEKLY",campaignNames:["Campaign"],wizardOptions};
  await saveWizardSchedule("client","owner",config,"session");
  expect(mocks.db.reportSchedule.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({enabled:true,settingsJson:expect.stringContaining('"intervalDays":3')})}));
  mocks.source.mockResolvedValue({platform:"META",rows:[{campaign_name:"Campaign"}]});
  await expect(saveWizardSchedule("client","owner",config,"csv-session")).rejects.toMatchObject({status:400});
  mocks.source.mockResolvedValue({platform:"META",metaAdAccountId:"other",rows:[{campaign_name:"Campaign"}]});
  await expect(saveWizardSchedule("client","owner",config,"foreign-session")).rejects.toMatchObject({status:400});
});
it("prepares a comparison using adjacent rolling windows and the saved metric choices",async()=>{
 const config={...settings,reportType:"COMPARISON",intervalDays:3,reportDays:7,anchorDate:"2026-11-23",campaignNames:["Campaign"],wizardOptions:{...wizardOptions,comparisonMetricKeys:["spend","impressions"]}};
 mocks.db.scheduledReportRun.findUnique.mockResolvedValue({...run,settingsJson:JSON.stringify({settings:config,accountId:"account",currency:"USD",timezone:"UTC"})});
 mocks.fetch.mockResolvedValue({rowCount:2,csvText:"Campaign name,Day,Amount spent (USD),Results,Result type,Impressions,Clicks (all),Link clicks\nCampaign,2026-11-22,50,5,On-Facebook leads,1000,30,20\nCampaign,2026-11-15,40,4,On-Facebook leads,800,25,15"});
 await processScheduledRun("run");
 expect(mocks.fetch).toHaveBeenCalledWith(expect.objectContaining({sinceIso:"2026-11-09",untilIso:"2026-11-22"}));
 expect(mocks.capacity).toHaveBeenCalled();
 const created=mocks.capacity.mock.calls[0][1].data;
 expect(created.reportType).toBe("COMPARISON");
 const payload=JSON.parse(created.jobPayload);
 expect(payload.kind).toBe("COMPARISON");
 expect(payload.comparisonData.periodALabel).toBe("Nov 16 - Nov 22, 2026");
 expect(payload.comparisonData.periodBLabel).toBe("Nov 9 - Nov 15, 2026");
});
const reviewedConfig = () => ({ ...settings, anchorDate: "2099-01-02", intervalDays: 7, reportDays: 7, reportType: "WEEKLY", campaignNames: ["Campaign"], wizardOptions });
function mockWizardSource() {
  mocks.db.client.findFirst.mockResolvedValue(client);
  mocks.source.mockResolvedValue({ platform: "META", metaAdAccountId: "account", rows: [{ campaign_name: "Campaign" }] });
}
it("edits the selected schedule without conflicting with another recurrence slot", async () => {
  mockWizardSource();
  mocks.db.reportSchedule.findUnique.mockResolvedValue({ ...run.schedule, id: "previous" });
  const config = { ...reviewedConfig(), cadence: "MONTHLY", intervalDays: undefined, monthDay: 2, reportType: "MONTHLY" };
  await saveWizardSchedule("client", "owner", config, "session", "previous");
  expect(mocks.db.reportSchedule.update).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: "previous" }, data: expect.objectContaining({ settingsJson: expect.stringContaining('"cadence":"MONTHLY"') }),
  }));
  expect(mocks.db.reportSchedule.update.mock.calls[0][0].data).not.toHaveProperty("cadence");
});
it("keeps independent seven- and fourteen-day automations and retries each create safely", async () => {
  mockWizardSource();
  const saved = new Map();
  mocks.db.reportSchedule.findUnique.mockImplementation(async ({ where }) => saved.get(where.id) ?? null);
  mocks.db.reportSchedule.create.mockImplementation(async ({ data }) => { saved.set(data.id, data); return data; });
  const ids = [];
  for (const [intervalDays, requestId] of [[7, "first-request"], [14, "second-request"]] as const) {
    const config = { ...reviewedConfig(), intervalDays };
    const first = await saveWizardSchedule("client", "owner", config, "session", undefined, requestId);
    const retry = await saveWizardSchedule("client", "owner", config, "session", undefined, requestId);
    expect(retry.id).toBe(first.id);
    ids.push(first.id);
  }
  expect(new Set(ids).size).toBe(2);
  expect(mocks.db.reportSchedule.create).toHaveBeenCalledTimes(2);
  expect(mocks.db.reportSchedule.upsert).not.toHaveBeenCalled();
  expect([...saved.values()].map(row => JSON.parse(row.settingsJson).intervalDays)).toEqual([7, 14]);
});
it("keeps an existing anchor and pending run when only report settings change", async () => {
  mockWizardSource();
  const old = { ...reviewedConfig(), anchorDate: "2020-01-02", intervalDays: 14 };
  const pending = new Date("2020-01-16T09:00Z");
  mocks.db.reportSchedule.findUnique.mockResolvedValue({ ...run.schedule, id: "previous", nextRunAt: pending, settingsJson: JSON.stringify(old) });
  await saveWizardSchedule("client", "owner", { ...old, recipients: ["new@example.com"] }, "session", "previous");
  expect(mocks.db.reportSchedule.update).toHaveBeenLastCalledWith(expect.objectContaining({
    where: { id: "previous" }, data: expect.objectContaining({ nextRunAt: pending, settingsJson: expect.stringContaining('"anchorDate":"2020-01-02"') }),
  }));
  await saveWizardSchedule("client", "owner", { ...old, time: "10:00" }, "session", "previous");
  const changed = mocks.db.reportSchedule.update.mock.calls[1][0].data;
  expect(JSON.parse(changed.settingsJson).anchorDate).toBe(old.anchorDate);
  expect(changed.nextRunAt.getTime()).toBeGreaterThan(Date.now());
  await expect(saveWizardSchedule("client", "owner", { ...old, anchorDate: "2020-02-02" }, "session", "previous")).rejects.toThrow("future");
  expect(mocks.db.reportSchedule.update).toHaveBeenCalledTimes(2);
});
it("rejects past first dates for new automations and foreign schedule edits", async () => {
  mockWizardSource();
  await expect(saveWizardSchedule("client", "owner", { ...reviewedConfig(), anchorDate: "2020-01-02" }, "session")).rejects.toThrow("future");
  mocks.db.reportSchedule.findUnique.mockResolvedValue({ ...run.schedule, clientId: "another-client" });
  await expect(saveWizardSchedule("client", "owner", reviewedConfig(), "session", "foreign")).rejects.toMatchObject({ status: 404 });
  expect(mocks.db.reportSchedule.create).not.toHaveBeenCalled();
  expect(mocks.db.reportSchedule.update).not.toHaveBeenCalled();
});
it("never overwrites a committed create when the same request ID is reused with different settings", async () => {
  mockWizardSource();
  mocks.db.reportSchedule.findUnique.mockResolvedValue({ ...run.schedule, settingsJson: "{}" });
  await expect(saveWizardSchedule("client", "owner", reviewedConfig(), "session", undefined, "committed-request")).rejects.toMatchObject({ status: 409 });
  expect(mocks.db.reportSchedule.update).not.toHaveBeenCalled();
  expect(mocks.db.reportSchedule.create).not.toHaveBeenCalled();
});

it("snapshots the selected month and uses it for the Meta import, report and verification", async () => {
  const dueAt = new Date("2026-12-26T09:00Z");
  const config = { ...settings, cadence: "MONTHLY", reportType: "MONTHLY", monthDay: 26, monthsBack: 2 };
  mocks.db.reportSchedule.findMany.mockResolvedValue([
    { ...run.schedule, settingsJson: JSON.stringify(config), nextRunAt: dueAt },
  ]);
  await enqueueDueSchedules(dueAt);
  const { create } = mocks.db.scheduledReportRun.upsert.mock.calls[0][0];
  expect(create.dueAt).toEqual(dueAt);
  expect(JSON.parse(create.settingsJson).settings.monthsBack).toBe(2);
  expect(mocks.db.reportSchedule.update).toHaveBeenCalledWith(expect.objectContaining({
    data: { nextRunAt: new Date("2027-01-26T09:00Z") },
  }));
  mocks.db.scheduledReportRun.findUnique.mockResolvedValue({ ...run, ...create, manual: false });
  await processScheduledRun("run");
  expect(mocks.fetch).toHaveBeenCalledWith(expect.objectContaining({
    sinceIso: "2026-10-01", untilIso: "2026-10-31",
  }));
  for (const action of [mocks.build, mocks.verify]) {
    const { formData } = action.mock.calls[0][0];
    expect(JSON.parse(formData.get("dateSelection"))).toEqual({
      mode: "custom", customStart: "2026-10-01", customEnd: "2026-10-31",
    });
  }
  expect(mocks.capacity).toHaveBeenCalled();
});
