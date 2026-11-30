export const CONVERSION_ESTIMATE =
  "Usually 3 business days after requirements are confirmed. Complex decks may take longer; we’ll confirm the estimate after review.";
export const CONVERSION_CHECKS = [
  "cover",
  "campaigns",
  "adSets",
  "tables",
  "charts",
  "aiText",
  "overviewAndUnits",
  "overflow",
  "pptxAndSlides",
] as const;
export const CONVERSION_LABELS: Record<string, string> = {
  SUBMITTED: "Submitted",
  IN_PROGRESS: "Being converted",
  NEEDS_INFO: "More information needed",
  READY_FOR_REVIEW: "Quality review",
  APPROVED: "Ready to use",
  REJECTED: "Unable to convert",
  CLOSED: "Closed",
  REMOVED: "Removed by customer",
};

export const CONVERSION_CHECK_LABELS: Record<string, string> = {
  cover: "Cover and headings",
  campaigns: "Campaign slides",
  adSets: "Ad-set slides",
  tables: "Metric tables and number reconciliation",
  charts: "Charts",
  aiText: "AI text and wrapping",
  overviewAndUnits: "Monthly overview and metric abbreviations",
  overflow: "Long text and multi-page overflow",
  pptxAndSlides: "PowerPoint and Google Slides exports",
};
