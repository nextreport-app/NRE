import type { CrmConfig, CrmField } from "../model";
import type { CrmRecord } from "../provider";
export const fields: CrmField[] = [
  { id: "__crm_record_id", label: "ID", kind: "text", options: [] },
  { id: "__crm_created_at", label: "Created", kind: "datetime", options: [] },
  {
    id: "__crm_currency",
    label: "Declared currency",
    kind: "text",
    options: [],
  },
  {
    id: "campaign_id",
    label: "Acquisition campaign ID",
    kind: "text",
    options: [],
  },
  {
    id: "stage",
    label: "Lifecycle stage",
    kind: "enum",
    options: [
      { value: "New", label: "New" },
      { value: "Qualified", label: "Qualified" },
      { value: "Won", label: "Won" },
      { value: "__crm_no_stage", label: "No stage" },
    ],
  },
  {
    id: "qualified_at",
    label: "First qualified",
    kind: "datetime",
    options: [],
  },
  { id: "won_at", label: "First won", kind: "datetime", options: [] },
  { id: "won_value", label: "Value at first win", kind: "number", options: [] },
  { id: "currency", label: "Currency", kind: "text", options: [] },
];
export const config: CrmConfig = {
  mapping: {
    version: 1,
    provider: "hubspot",
    unit: "lead",
    columns: {
      id: "__crm_record_id",
      acquired: "__crm_created_at",
      campaign: "campaign_id",
      stage: "stage",
      qualified: "qualified_at",
      won: "won_at",
      revenue: "won_value",
      currency: "currency",
    },
    campaignId: "all-campaigns",
    currency: "USD",
    dateFormat: "iso",
    stages: {
      New: "other",
      Qualified: "qualified",
      Won: "won",
      __crm_no_stage: "other",
    },
    revenueAtWon: true,
  },
  days: 30,
  maturityDays: 7,
  fixedCurrency: false,
  autoSync: false,
};
export const record: CrmRecord = {
  id: "r1",
  created: "2026-11-10T12:00:00Z",
  values: {
    campaign_id: "123",
    stage: "Won",
    qualified_at: "2026-11-11T12:00:00Z",
    won_at: "2026-11-12T12:00:00Z",
    won_value: "100",
    currency: "USD",
  },
};
