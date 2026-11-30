import { parseCsvText } from "../nre/parse-csv";
import { buildReportData, buildComparisonReportData } from "../nre/report-data";
import { renderPptx, renderComparisonPptx } from "../pptx/render";
export async function renderAgencyTemplatePreview(
  templateBuffer: Buffer,
  variant: "DARK" | "LIGHT",
  kind: "WEEKLY" | "MONTHLY" | "DAILY" | "COMPARISON" | "STRESS" = "WEEKLY",
) {
  const rows: string[] = [];
  for (
    let d = new Date("2026-10-01T12:00Z");
    d <= new Date("2026-11-21T12:00Z");
    d = new Date(d.getTime() + 86400000)
  )
    for (const [campaign, type, results] of [
      ["Sample lead campaign", "On-Facebook leads", 4],
      ["Sample traffic campaign", "Link clicks", 30],
      ...(kind === "STRESS"
        ? Array.from(
            { length: 12 },
            (_, i) =>
              [
                `Campaign ${i + 1} with a deliberately long client-specific name for overflow review`,
                "On-Facebook leads",
                4,
              ] as const,
          )
        : []),
    ])
      for (const adSet of [
        "Broad audience",
        "Retargeting audience with a long descriptive name",
      ])
        rows.push(
          `${campaign},${adSet},${d.toISOString().slice(0, 10)},20,${results},${type},1000,2000,50,30`,
        );
  const parsed = parseCsvText(
    "Campaign name,Ad set name,Day,Amount spent (USD),Results,Result type,Reach,Impressions,Clicks (all),Link clicks\n" +
      rows.join("\n"),
  );
  if (kind === "COMPARISON") {
    const data = buildComparisonReportData({
      accountName: "Sample client · comparison review",
      currencySymbol: "$",
      timezone: "UTC",
      mtdDailyRows: parsed.rows,
      periodA: { startIso: "2026-11-15", endIso: "2026-11-21" },
      periodB: { startIso: "2026-11-08", endIso: "2026-11-14" },
      now: new Date("2026-11-22T12:00Z"),
    });
    return renderComparisonPptx({
      templateBuffer,
      data,
      agencyName: "Sample agency",
      reportTitle: "SAMPLE COMPARISON — DESIGN REVIEW",
      isLightTemplate: variant === "LIGHT",
    });
  }
  const data = buildReportData({
    accountName: "Sample client · template preview",
    currencySymbol: "$",
    timezone: "UTC",
    monthlyBudget: 1500,
    showBudgetPacingOnCover: true,
    mtdDailyRows: parsed.rows,
    reportType: kind === "STRESS" ? "WEEKLY" : kind,
    now: new Date("2026-11-22T12:00Z"),
  });
  return renderPptx({
    templateBuffer,
    data,
    currencySymbol: "$",
    agencyName: "Sample agency",
    reportTitle: `SAMPLE ${kind} — DESIGN REVIEW`,
    isLightTemplate: variant === "LIGHT",
  });
}
