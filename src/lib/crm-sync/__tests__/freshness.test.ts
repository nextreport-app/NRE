import { expect, it } from "vitest";
import { snapshotFresh } from "../model";
import { buildRevenueReport } from "../report";
import { config, fields, record } from "./fixture";
const now = new Date("2026-11-20T23:00:00Z");
const report = () => buildRevenueReport([record], config, fields, { provider: "hubspot", version: 1, currency: "USD", timezone: "UTC", accountId: "123" }, now);
it("requires both a recent successful sync and the current local cohort window", () => {
  const snapshot = report();
  expect(snapshotFresh(snapshot, 1, null, now)).toBe(true);
  expect(snapshotFresh(snapshot, 1, null, new Date("2026-11-21T00:01:00Z"))).toBe(false);
  expect(snapshotFresh(snapshot, 2, null, now)).toBe(false);
  expect(snapshotFresh(snapshot, 1, "Partial sync", now)).toBe(false);
  expect(snapshotFresh(snapshot, 1, null, new Date("2026-11-20T22:00:00Z"))).toBe(false);
});
it("uses the source timezone at midnight, not the browser or UTC calendar", () => {
  const california = { ...report(), timezone: "America/Los_Angeles" };
  expect(snapshotFresh(california, 1, null, new Date("2026-11-21T01:00:00Z"))).toBe(true);
  expect(snapshotFresh(california, 1, null, new Date("2026-11-21T08:01:00Z"))).toBe(false);
});
it("rejects invalid windows or a changed outcome lag instead of marking them current", () => {
  expect(snapshotFresh({ ...report(), maturityDays: 2 }, 1, null, now)).toBe(false);
  expect(snapshotFresh({ ...report(), timezone: "invalid" }, 1, null, now)).toBe(false);
  expect(snapshotFresh({ ...report(), period: { start: "invalid", end: "invalid" } }, 1, null, now)).toBe(false);
});
