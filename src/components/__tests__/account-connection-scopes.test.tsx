vi.mock("@/components/account-appearance", () => ({ AccountAppearance: () => null }));
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "owner" } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: async () => ({ email: "owner@example.test", reportBrandingMode: "hidden", planId: "agency_plus", reportRetentionDays: 30 }) } } }));
vi.mock("@/lib/subscription", () => ({ isAdminEmail: () => false, getSubscriptionStatus: () => ({ planId: "agency_plus" }) }));
vi.mock("@/lib/visitor-geo", () => ({ getVisitorCountryCode: async () => "US", isIndiaCountryCode: () => false }));
vi.mock("next/navigation", () => ({ notFound: () => { throw Error("not found"); }, useRouter: () => ({ refresh() {} }) }));
vi.mock("@/components/toast", () => ({ useToast: () => ({ showToast() {} }) }));
vi.mock("@/components/account-settings-form", () => ({ AccountSettingsForm: () => null }));
vi.mock("@/components/agency-template-library", () => ({ AgencyTemplateLibrary: () => null }));
vi.mock("@/components/report-retention-settings", () => ({ ReportRetentionSettings: () => null }));
vi.mock("@/components/google-drive-settings", () => ({ GoogleDriveSettings: () => null }));
vi.mock("@/components/meta-ads-settings", () => ({ MetaAdsSettings: () => <p>Meta profile controls</p> }));
vi.mock("@/components/google-ads-settings", () => ({ GoogleAdsSettings: () => <button>Connect Google Ads</button> }));
vi.mock("@/components/tiktok-ads-settings", () => ({ TikTokAdsSettings: () => null }));
import AccountPage from "@/app/(dashboard)/account/page";

describe("Account connection scope layout", () => {
  it("keeps client analytics out of Account and automations visible at the bottom", async () => {
    const html = renderToStaticMarkup(await AccountPage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Manage Meta accounts, GA4 properties, Search Console sites and Drive folders in each client");
    expect(html).not.toContain('id="google-analytics"');
    expect(html).not.toContain('id="search-console"');
    expect(html).not.toContain('id="account-billing"');
    expect(html).not.toContain("Existing shared analytics profiles");
    const start = html.indexOf('<section id="automations"');
    expect(start).toBeGreaterThan(html.indexOf("Other platform connections"));
    expect(html).not.toMatch(/<summary[^>]*>Other platform connections/);
    expect(html).not.toMatch(/<summary[^>]*>Report notifications/);
    expect(html).not.toContain("Advanced: customize a NextReport base");
    expect(html).toContain("Save integrations");
  });
  it("routes old analytics callback feedback to client settings without rendering shared controls", async () => {
    const html = renderToStaticMarkup(await AccountPage({ searchParams: Promise.resolve({ ga4_connected: "1", gsc_connected: "1" }) }));
    expect(html).toContain("Manage analytics and Search Console connections in the relevant client");
    expect(html).toContain('href="/clients"');
    expect(html).not.toContain("Connect Search Console");
  });
});
