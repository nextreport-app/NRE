import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { WizardGenerateSuccessPanel } from "../ui/wizard-generate-success-panel";
import { wizardCopy } from "@/lib/wizard-i18n";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/hooks/use-wizard-copy", () => ({ useWizardCopy: () => wizardCopy("en") }));
const props = {
  clientName:"Example account",clientId:"client",reportId:"report",reportTitle:"Weekly Performance Report",reportType:"WEEKLY" as const,reportTypeLabel:"Weekly overview",wizardSharePlatformLabel:"Meta Ads",slideCount:7,dateRangeLabel:"06/11/2026 – 12/11/2026",downloadUrl:"https://example.invalid/report.pptx",shareToken:"abc123",publishedAt:null,generatedAt:"2026-11-13T06:00:00Z",clientCurrency:"INR",clientTimezone:"Asia/Kolkata",clientShareMessageCopied:false,shareLinkCopied:false,onCopyClientShareMessage:vi.fn(),onCopyShareLink:vi.fn(),persistGenerateSnapshot:vi.fn(),hasGoogleDriveConnected:false,driveView:"collapsed" as const,driveSaving:false,handleSaveButtonClick:vi.fn(),rememberedFolder:null,setDriveView:vi.fn(),copied:false,driveSaveUrl:null,handleCopyLink:vi.fn(),handleGenerateAnother:vi.fn(),
};
describe("concise generated-report panel",()=>{
  it("keeps the report identity and actions without repeated introductory copy",()=>{
    const html=renderToStaticMarkup(<WizardGenerateSuccessPanel {...props}/>);
    for(const text of ["Report ready","Weekly Performance Report","06/11/2026 – 12/11/2026","7 slides","13/11/2026","Edit browser report","Download PPTX","Share browser report","Copy link"]) expect(html).toContain(text);
    for(const text of ["Ready to review","The final touch","Includes last week","Review your slides before sharing with your client."]) expect(html).not.toContain(text);
    expect(html).toContain("Anyone with this link can view the report.");
    expect(html).not.toContain("Edit browser &amp; PPTX");
    expect(html.indexOf("Edit browser report")).toBeGreaterThan(html.indexOf("success-share-heading"));
    expect(html).not.toContain("Changes stay within each version.");
    expect(html).toContain("Connect Google Drive"); expect(html).toContain("Google Slides");
    expect(html).toContain("/api/google-drive/connect?clientId=client");
    expect(html).toContain('target="_blank"');
    for (const channel of ["whatsapp","email","copy","slack","telegram","teams"]) expect(html).toContain(`nre-share-${channel}`);
  });
  it("includes report-aware help and a client-specific restart with one client-switch location",()=>{
    const html=renderToStaticMarkup(<WizardGenerateSuccessPanel {...props}/>);
    expect(html).toContain("Need help with this report?");
    expect(html).toContain("Support ticket");
    expect(html).toContain("WhatsApp chat");
    expect(html).toContain("clientId=client&amp;reportId=report");
    expect(html).not.toContain('Choose your next step for');
    expect(html).toContain('Recent reports from');
    expect(html).toContain('href="/reports?client=client"');
    expect(html).toContain('Choose another client');expect(html).toContain('nre-success-next-actions');expect(html).toContain('Create another report');expect(html).not.toContain('View performance');expect(html).not.toContain('Automate reporting');
    expect(html).not.toContain('Review scheduled reports');expect(html).not.toContain('View all reports');expect(html).not.toContain('Client settings');
    expect(html).not.toContain("All clients");
    expect(html).toContain('href="/clients"');
    expect(html).toContain("Recent reports");
    expect(html).not.toContain("Report library");
    expect(html).toContain("Download or save a copy");
    for (const section of ["review","share","continue"]) {
      expect(html).toContain(`<h2 id="success-${section}-heading"`);
    }
    expect(html.match(/href="\/api\/google-drive\/connect/g)).toHaveLength(1);
    expect(html).not.toContain("under 5 minutes");
    expect(html.indexOf("Report help")).toBeGreaterThan(html.indexOf("What’s next?"));
  });
  it("retains discrepancy warnings prominently",()=>{
    const html=renderToStaticMarkup(<WizardGenerateSuccessPanel {...props} generatedWithCsvMismatch/>);
    expect(html).toContain(wizardCopy("en").csvMismatchShareWarningTitle);
    expect(html).toContain(wizardCopy("en").csvMismatchShareWarningBody);
  });
  it("keeps active Drive editing content available",()=>{
    const html=renderToStaticMarkup(<WizardGenerateSuccessPanel {...props} hasGoogleDriveConnected driveView="editing"><p>Folder editor</p></WizardGenerateSuccessPanel>);
    expect(html.indexOf("Folder editor")).toBeLessThan(html.indexOf("Save to Drive"));
    expect(html).toContain("Folder editor");expect(html).toContain("Save to Drive");
    expect(html).not.toContain("Connect Google Drive");
    const saved=renderToStaticMarkup(<WizardGenerateSuccessPanel {...props} hasGoogleDriveConnected driveSaveUrl="https://drive.google.com/file/d/example"/>);
    expect(saved).toContain('Open in Drive');expect(saved).not.toContain('role="progressbar"');
    // Only the filled export action needs a monochrome icon; the Drive heading keeps its brand colours.
    const driveAction=saved.match(/<a href="https:\/\/drive\.google\.com\/file\/d\/example"[^>]*>[\s\S]*?<\/a>/)?.[0]??"";
    expect(driveAction).toContain('Open in Drive');expect(driveAction).toContain('fill="currentColor"');expect(driveAction).not.toContain('fill="#4285F4"');
    const saving=renderToStaticMarkup(<WizardGenerateSuccessPanel {...props} hasGoogleDriveConnected driveSaving/>);
    expect(saving).toContain('aria-label="Saving report to Drive"');expect(saving).toContain('aria-busy="true"');
  });
  it("offers one download when a live link is not available yet",()=>{
    const html=renderToStaticMarkup(<WizardGenerateSuccessPanel {...props} shareToken={null}/>);
    expect(html.match(/Download PPTX/g)).toHaveLength(1);
    expect(html).toContain("Live link is still preparing");
  });
});

it("places the copy control inside the URL field and gives View its own rounded link", () => {
 const html=renderToStaticMarkup(<WizardGenerateSuccessPanel {...props}/>);
 const urlStart=html.indexOf('id="wizard-live-report-url"');
 const copyStart=html.indexOf('title="Copy link"',urlStart);
 const viewStart=html.indexOf('aria-label="View report (opens in a new tab)"',urlStart);
 expect(copyStart).toBeGreaterThan(urlStart);
 expect(viewStart).toBeGreaterThan(copyStart);
 expect(html).not.toContain('role="separator"');
 expect(html.slice(viewStart,viewStart+600)).toContain('rounded-lg');
 const copied=renderToStaticMarkup(<WizardGenerateSuccessPanel {...props} shareLinkCopied/>);
 expect(copied).toContain('title="Link copied"');
 expect(copied).toContain('role="status">Link copied');
});


it("shows the connected default Drive account without asking to reconnect", () => {
 const html=renderToStaticMarkup(<WizardGenerateSuccessPanel {...props} hasGoogleDriveConnected driveConnection={{connected:true,source:"shared",email:"shared@example.test",sharedAvailable:true,sharedEmail:"shared@example.test"}}/>);
 expect(html).toContain("Default Google Drive account");
 expect(html).toContain("shared@example.test");
 expect(html).toContain("Save to Drive");
 expect(html).not.toContain("Connect Google Drive");
});
it("offers an explicit shared-Drive switch for a disconnected client override", () => {
 const html=renderToStaticMarkup(<WizardGenerateSuccessPanel {...props} driveConnection={{connected:false,source:"client",email:null,sharedAvailable:true,sharedEmail:"shared@example.test"}} onUseSharedDrive={()=>{}}/>);
 expect(html).toContain("Use default Google Drive account");
 expect(html).toContain("Reconnect client Drive");
 expect(html).toContain("Your default Drive account is unchanged");
});
it("connects an absent default Drive account without creating a client override", () => {
 const html=renderToStaticMarkup(<WizardGenerateSuccessPanel {...props} driveConnection={{connected:false,source:"shared",email:null,sharedAvailable:false,sharedEmail:null}}/>);
 expect(html).toContain('href="/api/google-drive/connect"');
 expect(html).not.toContain('/api/google-drive/connect?clientId=');
});

it("keeps Copy message prominent, hides optional sharing and places email after Drive",()=>{
 const html=renderToStaticMarkup(<WizardGenerateSuccessPanel {...props} hasGoogleDriveConnected/>);
 const more=html.indexOf('More sharing options'),copy=html.indexOf('nre-share-copy');
 expect(copy).toBeLessThan(more);
 for(const channel of ['nre-share-whatsapp','nre-share-email','nre-share-slack','nre-share-telegram','nre-share-teams'])expect(html.indexOf(channel)).toBeGreaterThan(more);
 expect(html).toContain('Open Gmail');expect(html).toContain('https://mail.google.com/mail/?');expect(html).not.toContain('Open email app');expect(html).not.toContain('mailto:');
 expect(html.indexOf('aria-label="Report email"')).toBeGreaterThan(html.indexOf('id="success-share-heading"'));
 expect(html.indexOf('aria-label="Report email"')).toBeLessThan(html.indexOf('success-continue-heading'));
});
