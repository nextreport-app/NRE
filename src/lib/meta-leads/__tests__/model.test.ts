import { it, expect, vi, afterEach } from "vitest";
import Papa from "papaparse";
import {
  leadCsv,
  inputSchema,
  validateLeadRange,
  type LeadRecord,
} from "../model";
import { buildMetaConnectUrl, META_ADS_SCOPES } from "@/lib/meta-api";
afterEach(() => vi.unstubAllEnvs());
it("requests lead scopes only through the optional lead connection", () => {
  vi.stubEnv("META_APP_ID", "app");
  expect(META_ADS_SCOPES).toEqual(["ads_read", "email"]);
  const regular = new URL(buildMetaConnectUrl("https://test/cb", "s")),
    leads = new URL(buildMetaConnectUrl("https://test/cb", "s", true));
  expect(regular.searchParams.get("scope")).toBe("ads_read,email");
  expect(leads.searchParams.get("scope")).toContain("leads_retrieval");
  expect(leads.searchParams.get("auth_type")).toBe("rerequest");
  expect(leads.searchParams.get("scope")).toContain("ads_management");
  expect(leads.searchParams.get("scope")).toContain("pages_manage_ads");
  expect(leads.searchParams.get("scope")).not.toContain("pages_manage_metadata");
});
it("bounds date ranges to recent real UTC days without future dates", () => {
  const now = new Date("2026-12-05T12:00Z");
  expect(
    validateLeadRange({ start: "2026-12-01", end: "2026-12-05" }, now),
  ).toEqual({ start: "2026-12-01", end: "2026-12-05" });
  for (const r of [
    { start: "2026-02-30", end: "2026-03-01" },
    { start: "2026-12-06", end: "2026-12-06" },
    { start: "2026-01-01", end: "2026-12-01" },
    { start: "2026-12-05", end: "2026-12-04" },
  ])
    expect(() => validateLeadRange(r, now)).toThrow();
});
it("validates fixed-resource identifiers and cursor values", () => {
  expect(
    inputSchema.safeParse({
      action: "leads",
      accountId: "1",
      campaignId: "10",
      pageId: "30",
      formId: "40",
      range: { start: "2026-11-15", end: "2026-11-16" },
      after: "cursor==",
    }).success,
  ).toBe(true);
  expect(
    inputSchema.safeParse({
      action: "forms",
      accountId: "1",
      campaignId: "https://evil.test",
    }).success,
  ).toBe(false);
  expect(
    inputSchema.safeParse({
      action: "campaigns",
      accountId: "1",
      token: "secret",
    }).success,
  ).toBe(false);
});
it("exports all custom answers without allowing metadata collisions or spreadsheet formulas", () => {
  const lead: LeadRecord = {
    id: "12345678901234567",
    createdTime: "2026-11-15T12:00Z",
    campaignId: "10",
    campaignName: "=DANGER",
    adId: "20",
    adName: " \t=BAD",
    formId: "40",
    answers: {
      lead_id: ["fake"],
      full_name: ['Example, "Name"'],
      phone: ["+12345"],
      interests: ["A", "B"],
    },
  };
  const csv = leadCsv([lead], { start: "2026-11-15", end: "2026-11-15" }),
    parsed = Papa.parse<Record<string, string>>(csv, { header: true }).data[0];
  expect(parsed.lead_id).toBe("'12345678901234567");
  expect(parsed.campaign_name).toBe("'=DANGER");
  expect(parsed.ad_name.startsWith("'")).toBe(true);
  expect(parsed["answer:lead_id"]).toBe("fake");
  expect(parsed["answer:full_name"]).toBe('Example, "Name"');
  expect(parsed["answer:interests"]).toBe("A | B");
  expect(parsed["answer:phone"]).toBe("'+12345");
});

it("treats prototype-like custom questions as data even when other leads lack that answer", () => {
  const common = {
    id: "60",
    createdTime: "2026-11-15T12:00Z",
    campaignId: "10",
    campaignName: "A",
    adId: "20",
    adName: "Ad",
    formId: "40",
  };
  const csv = leadCsv(
    [
      {
        ...common,
        answers: JSON.parse('{"__proto__":["Safe"],"constructor":["Custom"]}'),
      },
      { ...common, id: "61", answers: {} },
    ],
    { start: "2026-11-15", end: "2026-11-15" },
  );
  expect(csv).toContain("answer:__proto__");
  expect(csv).toContain("Custom");
  expect(
    Papa.parse<Record<string, string>>(csv, { header: true }).data[1][
      "answer:constructor"
    ],
  ).toBe("");
});
