import { expect, it } from "vitest";
import { crmCompassSource } from "../crm-evidence";
import { answerCompass, compassFindings, guidedTopic } from "../model";
import { context } from "./fixture";
import { config, fields, record } from "../../crm-sync/__tests__/fixture";
import { buildRevenueReport } from "../../crm-sync/report";
const now = new Date("2026-11-20T12:00:00.000Z");
const client = { id: "client", currency: "USD", timezone: "UTC", metaAdAccountId: "act_123" };
function saved() {
  const snapshot = buildRevenueReport([record], config, fields, { provider: "hubspot", version: 1, currency: "USD", timezone: "UTC", accountId: "123" }, now);
  return { provider: "hubspot", version: 1, configJson: JSON.stringify(config), snapshotJson: JSON.stringify(snapshot), lastError: null as string | null };
}
const read = (value = saved(), day = now) => crmCompassSource(value, client, 7, day);
function changeSnapshot(mutate: (value: Record<string, unknown>) => void) {
  const value = saved(), snapshot = JSON.parse(value.snapshotJson);
  mutate(snapshot); value.snapshotJson = JSON.stringify(snapshot); return value;
}
it("provides a setup destination without reading a provider when CRM is absent", () => {
  expect(crmCompassSource(null, client, 7, now)).toMatchObject({ status: "missing", metrics: [], href: "/performance/revenue?client=client" });
});
it("reads aggregate outcomes, discloses different cohort windows and never invents a prior cohort", () => {
  const source = read();
  expect(source.status).toBe("ready");
  expect(source.current).toEqual({ startIso: "2026-10-21", endIso: "2026-11-12" });
  expect(source.previous).toBeNull();
  expect(source.note).toContain("30-day acquisition window");
  expect(source.note).toContain("marketing comparison is 7 days");
  expect(source.metrics.map(m => [m.label, m.current])).toEqual([["Qualified leads", 1], ["Won customers", 1], ["Recorded won value", 100], ["CRM acquisition leads", 1]]);
  expect(JSON.stringify(source)).not.toMatch(/qualified_at|won_at|won_value|__crm_record_id/);
});
it.each(["currency", "timezone", "metaAccountId", "provider", "sourceVersion"])("withholds a snapshot when its %s binding changes", key => {
  const value = changeSnapshot(s => { s[key] = key === "sourceVersion" ? 2 : "different"; });
  expect(read(value)).toMatchObject({ status: "partial", metrics: [], current: null });
});
it.each(["bad-json", "bad-config", "negative", "impossible", "invalid-calendar", "missing-values"])("handles %s evidence without breaking other sources", kind => {
  const value = saved();
  if (kind === "bad-json") value.snapshotJson = "{";
  if (kind === "bad-config") value.configJson = "{}";
  if (kind === "negative" || kind === "impossible" || kind === "missing-values") {
    const snapshot = JSON.parse(value.snapshotJson);
    if (kind === "negative") snapshot.campaigns[0].customers = -1;
    if (kind === "impossible") snapshot.campaigns[0].qualified = 20;
    if (kind === "missing-values") delete snapshot.campaigns[0].qualified;
    value.snapshotJson = JSON.stringify(snapshot);
  }
  if (kind === "invalid-calendar") value.snapshotJson = value.snapshotJson.replace('"2026-11-12"', '"2026-02-30"');
  const source = read(value);
  expect(source.status).not.toBe("ready"); expect(source.metrics).toEqual([]);
});
it("withholds stale, failed, future and rolled-over evidence", () => {
  expect(read({ ...saved(), lastError: "Sync failed" }).status).toBe("stale");
  expect(read(saved(), new Date("2026-11-21T15:00Z")).status).toBe("stale");
  expect(read(saved(), new Date("2026-11-20T11:00Z")).status).toBe("stale");
  expect(read(saved(), new Date("2026-11-21T00:01Z")).status).toBe("stale");
});
it("retains zero outcomes and never replaces unknown revenue with zero", () => {
  const source = read(changeSnapshot(s => {
    const campaigns = s.campaigns as { qualified: number; customers: number; value: number | null }[];
    campaigns[0].qualified = 0; campaigns[0].customers = 0; campaigns[0].value = null;
  }));
  expect(source.metrics.map(m => m.current)).toEqual([0, 0, null, 1]);
  const c = context(); c.sources.push(source);
  const answer = answerCompass(c, "business");
  expect(answer.findings).toHaveLength(3);
  expect(answer.findings.every(f => f.sourceId === "crm" && f.tone === "neutral")).toBe(true);
  expect(JSON.stringify(answer.findings)).not.toMatch(/NaN|Infinity|undefined/);
});
it("explains sales evidence without claiming profit, causation or a fabricated growth rate", () => {
  const c = context(); c.sources.push(read());
  const answer = answerCompass(c, "business");
  expect(answer.findings).toHaveLength(4);
  expect(answer.text).toContain("cannot determine profitability");
  expect(answer.findings.every(f => f.evidence.includes("trend cannot be calculated") && !!f.meaning)).toBe(true);
  expect(answer.findings.map(f => f.evidence).join(" ")).not.toMatch(/%|previously/);
  expect(answer.limitations.some(l => l.includes("unmatched"))).toBe(true);
  expect(guidedTopic("How many leads became customers?")).toBe("business");
});
it("adds source-specific interpretation without changing the underlying marketing figures", () => {
  const findings = compassFindings(context());
  expect(findings.every(f => !!f.meaning)).toBe(true);
  expect(findings[0].meaning).toContain("Spend shows");
  expect(findings[1].evidence).toContain("50.0% lower");
});
it("never presents a partial campaign subset as a complete revenue total", () => {
  const source = read(changeSnapshot(s => {
    const campaigns = s.campaigns as { campaignId: string; name: string; value: number | null }[];
    campaigns.push({ ...campaigns[0], campaignId: "another", name: "Another campaign", value: null });
  }));
  expect(source.status).toBe("ready");
  expect(source.metrics.find(m => m.label === "Recorded won value")?.current).toBeNull();
});
it("keeps a CRM next action visible alongside marketing actions", () => {
  const c = context(); c.sources.push(read());
  const answer = answerCompass(c, "overview");
  expect(answer.nextSteps.some(s => s.includes("sales milestones"))).toBe(true);
  expect(answer.nextSteps).toHaveLength(3);
});
