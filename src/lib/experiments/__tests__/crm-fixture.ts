import type { CrmMapping } from "../crm-mapping";
import type { CohortImportContext } from "../cohort-import";
export const crmMapping: CrmMapping = {
  version: 1,
  provider: "hubspot",
  unit: "lead",
  columns: {
    id: "Record ID",
    acquired: "Create Date",
    campaign: "Campaign ID",
    stage: "Stage",
    qualified: "Qualified At",
    won: "Won At",
    revenue: "Value At Won",
    currency: "Currency",
  },
  campaignId: "123",
  currency: "USD",
  dateFormat: "iso",
  stages: { New: "other", Qualified: "qualified", Won: "won", Lost: "other" },
  revenueAtWon: true,
};
export const crmContext: CohortImportContext = {
  period: { start: "2026-11-01", end: "2026-11-07" },
  scope: "Test campaign",
  currency: "USD",
  maturityDays: 7,
};
export const crmHeaders = [
  "Record ID",
  "Create Date",
  "Campaign ID",
  "Stage",
  "Qualified At",
  "Won At",
  "Value At Won",
  "Currency",
  "Email",
];
export const crmRows = [
  [
    "r1",
    "2026-11-01",
    "123",
    "Won",
    "2026-11-02",
    "2026-11-03",
    "100.10",
    "USD",
    "ignored@example.test",
  ],
  [
    "r2",
    "2026-11-02",
    "123",
    "Qualified",
    "2026-11-04",
    "",
    "",
    "USD",
    "another@example.test",
  ],
  ["r3", "2026-11-03", "123", "New", "", "", "", "USD", "third@example.test"],
];
