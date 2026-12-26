import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  prepareEvidence,
  evidenceForMonth,
  aggregateLeadQuality,
  socialRows,
} from "../evidence-store";
import { evidenceInput } from "../evidence";
import type { Client } from "@/generated/prisma/client";
const mocks = vi.hoisted(() => ({
  client: vi.fn(),
  experiment: vi.fn(),
  saved: vi.fn(),
  context: vi.fn(),
  findings: vi.fn(),
  page: vi.fn(),
  snap: vi.fn(),
}));
vi.mock("../../prisma", () => ({
  prisma: {
    client: { findFirst: mocks.client },
    clientReportEvidence: { findMany: mocks.saved },
    performanceExperiment: { findFirst: mocks.experiment },
    socialSnapshot: { findUnique: mocks.snap },
  },
}));
vi.mock("../../compass/service", () => ({ loadCompassContext: mocks.context }));
vi.mock("../../compass/model", () => ({ compassFindings: mocks.findings }));
vi.mock("../../social/service", () => ({
  ownedSocialProperty: mocks.page,
  socialVersion: () => 1,
}));
vi.mock("../../social/coach-store", () => ({
  coachScope: async () => ({ owner: "user" }),
  coachRecord: (x: unknown) => x,
}));
const client = {
  id: "client",
  userId: "user",
  currency: "USD",
  timezone: "UTC",
  accountName: "Test client",
  ga4PropertyId: "123",
} as Client;
const checkedAt = "2024-01-26T12:00:00.000Z";
const compass = {
  kind: "COMPASS" as const,
  days: 7 as const,
  checkedAt,
  finding: "change",
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.client.mockResolvedValue(client);
  mocks.page.mockResolvedValue({
    id: "property",
    pageId: "abc",
    name: "Test Page",
    instagramId: null,
  });
  mocks.context.mockResolvedValue({
    sources: [
      {
        id: "ga4",
        status: "ready",
        name: "Analytics",
        current: { startIso: "2024-01-19", endIso: "2024-01-25" },
        checkedAt,
        timezone: "UTC",
      },
    ],
  });
  mocks.findings.mockReturnValue([
    {
      id: "change",
      sourceId: "ga4",
      title: "Change",
      evidence: "10 sessions",
      prompt: "private",
    },
  ]);
});
describe("optional sections", () => {
  it("requires ownership and an unchanged Compass source before saving anything", async () => {
    mocks.client.mockResolvedValueOnce(null);
    await expect(
      prepareEvidence("stranger", "client", compass, "", null),
    ).rejects.toMatchObject({ status: 404 });
    expect(mocks.context).not.toHaveBeenCalled();
    await expect(
      prepareEvidence(
        "user",
        "client",
        { ...compass, checkedAt: "2024-01-27T12:00:00Z" },
        "",
        null,
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      evidenceInput.safeParse({ ...compass, rows: [["fabricated", "value"]] })
        .success,
    ).toBe(false);
  });
  it("retains only dated observations, keeps reminders private and drops mismatched client bindings", async () => {
    const note = await prepareEvidence(
      "user",
      "client",
      compass,
      "Discuss traffic",
      "2024-02-09",
    );
    expect(note.sectionJson).toContain("10 sessions");
    expect(note.sectionJson).not.toMatch(/private|2024-02-09/);
    const changed = await prepareEvidence(
      "user",
      "client",
      compass,
      "Recheck data",
      null,
    );
    expect(changed.id).not.toBe(note.id);
    mocks.saved.mockResolvedValue([{ ...note, property: null }]);
    expect(await evidenceForMonth(client, "2024-01")).toMatchObject([
      { id: note.id, stale: true },
    ]);
    expect(
      await evidenceForMonth({ ...client, ga4PropertyId: "456" }, "2024-01"),
    ).toEqual([]);
    expect(
      await evidenceForMonth({ ...client, id: "other" }, "2024-01"),
    ).toEqual([]);
    expect(mocks.saved.mock.calls[0][0].where).toMatchObject({
      clientId: "client",
      client: { userId: "user" },
      endIso: { startsWith: "2024-01-" },
    });
  });
  it("keeps paid and organic results distinct, retains zero and never falls back to all activity", () => {
    const data = {
      availableModes: ["all", "organic"],
      range: { previous: { start: "2024-01-01", end: "2024-01-07" } },
      metrics: [
        {
          label: "Reactions",
          current: { organic: { value: 0 }, all: { value: 76 } },
          previous: { organic: { value: 9 } },
        },
      ],
    } as unknown as Parameters<typeof socialRows>[0];
    expect(socialRows(data, "organic")).toContainEqual(["Reactions", "9 → 0"]);
    expect(() => socialRows(data, "paid")).toThrow();
  });
  it("excludes unmatched campaigns, immature records, and unknown qualification totals", () => {
    const campaign = {
      campaignId: "private",
      match: "matched",
      matureRecords: 3,
      leads: 3,
      qualified: null,
      customers: 1,
    };
    const data = {
      campaigns: [
        campaign,
        { ...campaign, match: "unmatched", leads: 44 },
        { ...campaign, matureRecords: 0, leads: 10 },
      ],
      immature: 10,
      maturityDays: 14,
    } as unknown as Parameters<typeof aggregateLeadQuality>[0];
    const values = Object.fromEntries(aggregateLeadQuality(data));
    expect(values["CRM leads in matched mature records"]).toBe("3");
    expect(values["Qualified leads"]).toBe("Unavailable");
    expect(values["Mature records without an exact campaign match"]).toBe("3");
    expect(JSON.stringify(values)).not.toContain("private");
  });
  it("rechecks the completed Coach version and omits internal notes, captions and other clients", async () => {
    const input = {
      kind: "COACH" as const,
      platform: "facebook" as const,
      propertyId: "property",
      experimentId: "exp",
      version: 4,
    };
    const review = {
      kind: "inconclusive",
      value: 0,
      baseline: 3,
      observation: { observedAt: checkedAt },
    };
    const result = {
      clientId: "client",
      plan: { peers: [{}, {}], goal: "discovery" },
      privateNotes: "private",
      publication: {
        review,
        post: {
          platform: "facebook",
          caption: "private",
          publishedAt: "2024-01-02T14:00:00Z",
        },
      },
    };
    mocks.experiment
      .mockResolvedValueOnce({ ...result, clientId: "other" })
      .mockResolvedValue(result);
    await expect(
      prepareEvidence("user", "client", input, "", null),
    ).rejects.toMatchObject({ status: 409 });
    const note = await prepareEvidence("user", "client", input, "", null);
    expect(mocks.experiment.mock.calls[0][0].where).toMatchObject({
      owner: "user",
      version: 4,
      id: "exp",
      status: "completed",
    });
    expect(note.sectionJson).toContain("inconclusive");
    expect(note.sectionJson).not.toContain("private");
    mocks.saved.mockResolvedValue([
      {
        ...note,
        property: {
          pageId: "abc",
          instagramId: null,
          connection: { userId: "stranger" },
        },
      },
    ]);
    expect(await evidenceForMonth(client, "2024-01")).toEqual([]);
  });
});
