import { expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import type { Client } from "@/generated/prisma/client";
import { metaApiImportRange } from "@/lib/nre/meta-api-import-range";
import { parseCsvText } from "@/lib/nre/parse-csv";
import { buildStandardReportForWizard } from "@/lib/nre/report-engine/build-standard-from-wizard";
import { computeWizardUploadDateContext } from "@/lib/nre/wizard-upload-date-context";
import { renderPptx } from "@/lib/pptx/render";
import { dashboardReportType } from "../saved-setup";

vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: vi.fn().mockResolvedValue(null) } } }));

const now = new Date("2026-12-26T05:00:00Z");
const timezone = "Asia/Kolkata";
const client = { id: "client", userId: "user", accountName: "Example", currency: "INR", timezone,
  monthlyBudget: null, previousMonthDataUrl: null, campaignObjectiveCache: null } as Client;

it.each([
  ["2026-08-01","2026-08-31","MONTHLY"],
  ["2024-02-01","2024-02-29","MONTHLY"],
  ["2026-12-01","2026-12-25","MONTHLY"],
  ["2026-08-01","2026-08-24","WEEKLY"],
  ["2026-07-31","2026-08-24","WEEKLY"],
  ["2026-11-30","2026-12-02","WEEKLY"],
])("maps %s to %s to the matching campaign layout", (startIso, endIso, expected) => {
  expect(dashboardReportType({startIso,endIso},timezone,now)).toBe(expected);
});

it.each(["2026-08-31", "2026-08-24"])("keeps the import, review and PowerPoint in August when reopened in December (%s)", async endIso => {
  const startIso = endIso.endsWith("31") ? "2026-08-01" : "2026-08-18";
  const reportType = dashboardReportType({startIso,endIso},timezone,now);
  const dateSelection = { mode: "custom" as const, customStart:startIso, customEnd:endIso };
  const range = metaApiImportRange({reportType,dateSelection,anchorToSelection:true,includePreviousMonthComparison:reportType==="WEEKLY"},now,timezone);
  expect(range).toEqual({sinceIso: reportType==="MONTHLY" ? "2026-08-01" : "2026-07-01", untilIso:endIso});
  const parsed = parseCsvText(`Campaign name,Ad set name,Day,Amount spent (INR),Results,Result type,Reach,Impressions,Link clicks,Clicks (all),NRE API range start,NRE API range end
Example,Set,2026-08-19,5309.28,248,Leads (form),12054,29715,692,1040,${range.sinceIso},${endIso}`);
  expect(computeWizardUploadDateContext(parsed.rows,timezone,now).mtdRange).toEqual({startIso:"2026-08-01",endIso});
  const formData = new FormData();
  formData.set("reportType",JSON.stringify(reportType));
  formData.set("dateSelection",JSON.stringify(dateSelection));
  formData.set("selectedAdSets","[]");
  const built = await buildStandardReportForWizard({client,platform:"META",mtdParsed:parsed,formData,now});
  if (!("data" in built)) throw Error(built.error);
  expect(built.data.mtdSpendTotal).toBeCloseTo(5309.28);
  const ppt = await renderPptx({data:built.data,templateBuffer:readFileSync("templates/dark.pptx"),currencySymbol:"₹",agencyName:null});
  const zip = await JSZip.loadAsync(ppt);
  const names = Object.keys(zip.files).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name));
  const xml = (await Promise.all(names.map(name=>zip.file(name)!.async("string")))).join("");
  expect(xml).toContain("₹5,309.28");
  expect(xml).toContain("₹21.41");
  expect(xml).toContain("248");
  expect(xml).toContain("August");
  expect(xml).not.toMatch(/>Dec(ember)? (1|2)/);
});

it("never lets a future dashboard date advance the validation clock",()=>{
  expect(()=>metaApiImportRange({reportType:"WEEKLY",anchorToSelection:true,dateSelection:{mode:"custom",customStart:"2026-12-24",customEnd:"2026-12-28"}},now,timezone)).toThrow();
});
