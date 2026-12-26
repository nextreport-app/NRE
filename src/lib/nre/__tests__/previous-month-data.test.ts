import { describe, expect, it, vi } from "vitest";
import { loadPreviousMonthCampaignSummary, loadPreviousMonthDataRows } from "../previous-month-data";

vi.mock("@/lib/storage", () => ({
  readPreviousMonthDataFile: vi.fn(),
}));

import { readPreviousMonthDataFile } from "@/lib/storage";

const CSV_HEADER =
  "Campaign name,Delivery status,Amount spent,Reach,Impressions,Results,CTR,CPC,Reporting starts,Reporting ends";

/**
 * Regression coverage for the Previous Month Data / Combined Total bug: a
 * client selects 2 campaigns for Previous Month Data (one of them PAUSED,
 * with real spend) and both must come back from loadPreviousMonthDataRows —
 * neither silently dropped for being the "second" match nor excluded for
 * being paused.
 */
describe("loadPreviousMonthDataRows — previousMonthSelectedCampaigns bug fix", () => {
  const csv = [
    CSV_HEADER,
    "Campaign A,active,500,2000,4000,10,2%,3,01-06-2026,30-06-2026",
    "Campaign B,paused,300,1000,2000,5,1.5%,2,01-06-2026,30-06-2026",
    "Campaign C,active,900,5000,8000,0,0.5%,0,01-06-2026,30-06-2026",
  ].join("\n");

  it("includes ALL campaigns listed in previousMonthSelectedCampaigns, regardless of delivery status", async () => {
    vi.mocked(readPreviousMonthDataFile).mockResolvedValue(Buffer.from(csv));

    const rows = await loadPreviousMonthDataRows({
      previousMonthDataUrl: "https://blob.example/previous-month-data/client1/file.csv",
      previousMonthSelectedCampaigns: JSON.stringify(["Campaign A", "Campaign B"]),
    });

    expect(rows?.map((r) => r.campaign_name)).toEqual(["Campaign A", "Campaign B"]);
    // Campaign B is paused but still included — delivery status must never
    // exclude a selected campaign's previous-month spend.
    expect(rows?.find((r) => r.campaign_name === "Campaign B")?.spend).toBe("300");
  });

  it("matches campaign names case-insensitively", async () => {
    vi.mocked(readPreviousMonthDataFile).mockResolvedValue(Buffer.from(csv));

    const rows = await loadPreviousMonthDataRows({
      previousMonthDataUrl: "https://blob.example/previous-month-data/client1/file.csv",
      previousMonthSelectedCampaigns: JSON.stringify(["campaign a", "CAMPAIGN B"]),
    });

    expect(rows?.map((r) => r.campaign_name).sort()).toEqual(["Campaign A", "Campaign B"]);
  });

  it("excludes sub-threshold spend campaigns when saved selection is null (legacy all-selected)", async () => {
    vi.mocked(readPreviousMonthDataFile).mockResolvedValue(Buffer.from(csv));

    const rows = await loadPreviousMonthDataRows({
      previousMonthDataUrl: "https://blob.example/previous-month-data/client1/file.csv",
      previousMonthSelectedCampaigns: null,
    });

    expect(rows?.map((r) => r.campaign_name)).toEqual(["Campaign A", "Campaign B", "Campaign C"]);
  });

  it("excludes sub-threshold spend when saved selection lists every campaign (legacy upload)", async () => {
    const lowSpendCsv = [
      CSV_HEADER,
      "Big Co,active,500,2000,4000,10,2%,3,01-06-2026,30-06-2026",
      "Tiny Co,active,2,100,200,0,0.5%,0,01-06-2026,30-06-2026",
    ].join("\n");
    vi.mocked(readPreviousMonthDataFile).mockResolvedValue(Buffer.from(lowSpendCsv));

    const rows = await loadPreviousMonthDataRows({
      previousMonthDataUrl: "https://blob.example/previous-month-data/client1/file.csv",
      previousMonthSelectedCampaigns: JSON.stringify(["Big Co", "Tiny Co"]),
    });

    expect(rows?.map((r) => r.campaign_name)).toEqual(["Big Co"]);
  });

  it("excludes a campaign not present in previousMonthSelectedCampaigns", async () => {
    vi.mocked(readPreviousMonthDataFile).mockResolvedValue(Buffer.from(csv));

    const rows = await loadPreviousMonthDataRows({
      previousMonthDataUrl: "https://blob.example/previous-month-data/client1/file.csv",
      previousMonthSelectedCampaigns: JSON.stringify(["Campaign A"]),
    });

    expect(rows?.map((r) => r.campaign_name)).toEqual(["Campaign A"]);
  });
});

it('reads saved checkbox snapshots while keeping the report selection unchanged', async () => {
 const {parsePreviousMonthSelectedCampaigns,parsePreviousMonthKnownCampaigns}=await import('../previous-month-data');
 const raw=JSON.stringify({selectedCampaigns:['Kept'],knownCampaigns:['Kept','Excluded']});
 expect(parsePreviousMonthSelectedCampaigns(raw)).toEqual(['Kept']);
 expect(parsePreviousMonthKnownCampaigns(raw)).toEqual(['Kept','Excluded']);
 expect(parsePreviousMonthSelectedCampaigns('["Legacy"]')).toEqual(['Legacy']);
 expect(parsePreviousMonthKnownCampaigns('["Legacy"]')).toBeNull();
});

it("reads a single upload for both active campaign names and spend, including zero spend badges", async () => {
  const csv = [
    CSV_HEADER,
    "B,active,12,20,40,1,2%,3,01-06-2026,30-06-2026",
    "A,paused,10,20,40,1,2%,3,01-06-2026,30-06-2026",
    "B,active,9,20,40,1,2%,3,01-06-2026,30-06-2026",
    "C,paused,0,0,0,0,0%,0,01-06-2026,30-06-2026",
  ].join("\n");
  const read = vi.mocked(readPreviousMonthDataFile).mockClear().mockResolvedValue(Buffer.from(csv));
  expect(await loadPreviousMonthCampaignSummary("test.csv")).toEqual({
    campaigns: ["A", "B"], campaignSpend: { A: 10, B: 21, C: 0 },
  });
  expect(read).toHaveBeenCalledTimes(1);
});
