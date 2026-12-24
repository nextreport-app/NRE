import { describe, expect, it } from "vitest";
import { parseCsvText } from "../parse-csv";
import { validateMtdDailyCsv } from "../validate";

function check(cells?: string[]) {
  const parsed = parseCsvText([
    "Campaign name,Day,Amount spent (USD),Results,Result type,Impressions" + (cells ? ",Reach" : ""),
    ...[1, 2].map((day, i) => "Example,2026-12-0" + day + ",10,2,Leads (form),200" + (cells ? "," + cells[i] : "")),
  ].join("\n"));
  const result = validateMtdDailyCsv(parsed.colMap, parsed.rows, new Date("2026-12-05T12:00:00Z"), parsed.headers, "META", undefined, "COMPARISON");
  expect(result.valid).toBe(true);
  return result.warnings.filter(w => w.field === "metrics").map(w => w.message).join(" ");
}

describe("Comparison reach guidance", () => {
  it.each([
    { cells: undefined }, { cells: ["", ""] }, { cells: ["100", ""] },
  ])("explains unavailable reach for $cells without forecasting a numeric zero", ({ cells }) => {
    expect(check(cells)).toMatch(/reach.*N\/A/i);
    expect(check(cells)).not.toContain("show as 0");
  });
  it("does not describe an exported zero as blank", () => {
    expect(check(["0", "0"])).not.toMatch(/blank|N\/A|missing/i);
    expect(check(["50", "75"])).toBe("");
  });
});
