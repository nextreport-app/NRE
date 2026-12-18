import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { WizardLeaveDialog } from "../ui/wizard-leave-dialog";
import { useReportUploadWizard } from "../use-report-upload-wizard";
const navigation = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(navigation.query), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/components/toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("@/components/site-theme-provider", () => ({ useSiteTheme: () => ({ locale: "en" }) }));
function EntryProbe({initialReportingTask}:{initialReportingTask?:import("../types").ReportUploadWizardProps["initialReportingTask"]}={}) {
  const w = useReportUploadWizard({ initialReportingTask,clientId: "example", clientName: "Example", clientTimezone: "UTC", currencySymbol: "$", hasGoogleDriveConnected: false, initialLastDriveFolderId: null, initialLastDriveFolderName: null, initialPreviousMonthDataUpdatedAt: null, hasPreviousMonthData: false, clientTemplate: "DARK" });
  return <output>{JSON.stringify({ step: w.step,reportType:w.reportType,reportSelection:w.reportSelection, hasResumeControl: "resumeSavedWizardDraft" in w, resumingReport: w.resumeBootstrapping, uploadSessionId: w.uploadSessionId })}</output>;
}
afterEach(() => { vi.unstubAllGlobals(); navigation.query = ""; });
describe("new report entry", () => {
  it.each([2, 3, 4])("does not bootstrap saved step %i when opening a new report", step => {
    // Simulate the stale tab session that survives laptop sleep and re-login.
    const draft = { version: 1, savedAt: new Date().toISOString(), step, uploadSessionId: "saved-session", platform: "META", reportType: "WEEKLY" };
    vi.stubGlobal("window", {});
    vi.stubGlobal("sessionStorage", { getItem: () => JSON.stringify(draft) });
    const html = renderToStaticMarkup(<EntryProbe />);
    expect(html).toContain('&quot;step&quot;:1');
    expect(html).toContain('&quot;hasResumeControl&quot;:false');
    expect(html).toContain('&quot;uploadSessionId&quot;:null');
  });
  it("explains that leaving discards the unfinished setup", () => {
    const html = renderToStaticMarkup(<WizardLeaveDialog open onStay={() => {}} onLeave={() => {}} />);
    expect(html).toContain("Your unfinished setup will not be saved");
    expect(html).not.toContain("Your progress is saved");
  });
  it("preserves explicit generated-report return handling", () => {
    navigation.query = "resumeReport=existing-report";
    expect(renderToStaticMarkup(<EntryProbe />)).toContain('&quot;resumingReport&quot;:true');
  });
});

it("starts a fresh routine with its requested layout instead of silently choosing Weekly",()=>{
 const html=renderToStaticMarkup(<EntryProbe initialReportingTask={{reportType:"MONTHLY",reportSelection:null}}/>);
 expect(html).toContain('&quot;reportType&quot;:&quot;MONTHLY&quot;');expect(html).toContain('&quot;step&quot;:1');
 const creative=renderToStaticMarkup(<EntryProbe initialReportingTask={{reportType:"WEEKLY",reportSelection:{kind:"CREATIVE"}}}/>);
 expect(creative).toContain('&quot;kind&quot;:&quot;CREATIVE&quot;');
});
