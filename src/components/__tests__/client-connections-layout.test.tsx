import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ClientProviderSettings } from "../client-provider-settings";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

describe("Client connection workspace", () => {
  it("keeps property selection with GA4 and labels shared automations and offers the saved Meta profile chooser", () => {
    const html = renderToStaticMarkup(<ClientProviderSettings
      clientId="client-a"
      connections={[
        { provider: "ga4", scoped: true, connected: true, label: "client@example.test", configured: true },
        { provider: "meta", scoped: false, connected: true, label: "Agency profile", configured: true },
        { provider: "tiktok", scoped: false, connected: false, label: null, configured: false },
      ]}
      ga4Property={<div id="website-analytics">Property selector</div>}
      automations={<div>Slack, Zapier &amp; Make · Agency-wide</div>}
    />);
    const ga4Card = html.slice(html.indexOf("<article"), html.indexOf("</article>"));
    expect(ga4Card).toContain('id="website-analytics"');
    expect(ga4Card).toContain("Property selector");
    expect(html).toContain('href="/api/ga4/connect?clientId=client-a"');
    expect(html).toContain('aria-label="Facebook profile"');
    expect(html).toContain('href="/api/meta/connect"');
    expect(html).not.toContain('href="/api/meta/connect?clientId=client-a"');
    expect(html).not.toContain("/api/tiktok/connect");
    expect(html).toContain("Choose different login");
    expect(ga4Card).toContain("Google login");
    expect(ga4Card).toContain("Disconnect login");
    expect(ga4Card).not.toContain("Use agency login");
    expect(html).toContain("Agency-wide");
    expect(html).not.toContain("Other clients keep their connections");
    expect(html).not.toContain("After changing a Meta");
  });
});

it("starts an unconfigured analytics client without a shared email or property loader", () => {
  const html=renderToStaticMarkup(<ClientProviderSettings clientId="fresh" connections={[{provider:"ga4",scoped:false,connected:false,label:null,configured:true},{provider:"gsc",scoped:false,connected:false,label:null,configured:true}]} />);
  expect(html).toContain("Not connected");
  expect(html).toContain("Connect for this client");
  expect(html).not.toContain("Agency login");
  expect(html).not.toContain("Choose different login");
  expect(html).not.toContain("Use agency login");
});

it.each([true, false])("places Drive above ad accounts and hides TikTok only for India (%s)", restricted => {
  const providers = ["meta", "google-ads", "tiktok", "google-drive", "gsc", "ga4"] as const;
  const html = renderToStaticMarkup(<ClientProviderSettings clientId="example" tiktokRegionRestricted={restricted} connections={providers.map(provider => ({provider,scoped:false,connected:false,label:null,configured:false}))}/>);
  const titles = [...html.matchAll(/<h3[^>]*>([^<]+)<\/h3>/g)].map(match => match[1]);
  expect(titles).toEqual(["Google Analytics (GA4)", "Google Search Console", "Google Drive", "Meta Ads", "Google Ads", ...(restricted ? [] : ["TikTok Ads"])]);
  const drive = html.split("<article").find(article => article.includes(">Google Drive</h3>"))!;
  expect(drive.slice(0,drive.indexOf(">"))).toContain("sm:col-span-2");
  if (restricted) expect(html).not.toContain("TikTok");
});

it.each(["meta", "ga4", "gsc", "google-drive", "google-ads", "tiktok"] as const)("opens %s authorization separately without exposing the original window", provider => {
  const html = renderToStaticMarkup(<ClientProviderSettings clientId="client-a" connections={[{provider, scoped: true, connected: false, label: null, configured: true}]}/>);
  const links = [...html.matchAll(/<a\b[^>]*>/g)].map(match => match[0]).filter(tag => tag.includes("/connect"));
  expect(links.length).toBeGreaterThan(0);
  for (const link of links) {
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
  }
});


it("explains shared Drive inheritance and labels overriding connections explicitly",()=>{
 const shared=renderToStaticMarkup(<ClientProviderSettings clientId="client" sharedDriveAvailable connections={[{provider:"google-drive",scoped:false,connected:true,label:"shared@example.test",configured:true}]}/>);
 expect(shared).toContain("Shared Drive");
 expect(shared).toContain("No separate client connection is needed");
 expect(shared).toContain("Use a different Drive for this client");
 const overridden=renderToStaticMarkup(<ClientProviderSettings clientId="client" sharedDriveAvailable connections={[{provider:"google-drive",scoped:true,connected:false,label:null,configured:true}]}/>);
 expect(overridden).toContain("Use shared Google Drive");
 expect(overridden).toContain("Reconnect client Drive");
 expect(overridden).toContain("takes precedence over the shared Drive");
});
