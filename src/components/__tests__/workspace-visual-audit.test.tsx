import AdminTemplates from "@/app/(dashboard)/admin/templates/page";
import AdminLogin from "@/app/admin/login/page";
import LightPreview from "@/app/light-preview/page";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { writeFileSync, mkdirSync } from "node:fs";
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));
const state = vi.hoisted(() => ({
  path: "/clients",
  user: {} as Record<string, unknown>,
  client: {} as Record<string, unknown>,
  report: {} as Record<string, unknown>,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => state.path,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  redirect: (p: string) => {
    throw Error("redirect:" + p);
  },
  permanentRedirect: (p: string) => {
    throw Error("redirect:" + p);
  },
  notFound: () => {
    throw Error("not found");
  },
}));
vi.mock("next-auth/react", () => ({
  useSession: () => ({
    data: { user: { id: "owner", email: "owner@example.test" } },
    status: "authenticated",
  }),
  signOut: () => {},
}));
vi.mock("@/lib/auth", () => ({
  auth: async () =>
    [
      "/clients",
      "/performance",
      "/reports",
      "/account",
      "/billing",
      "/support",
      "/admin",
    ].some((p) => state.path.startsWith(p))
      ? { user: { id: "owner", email: "owner@example.test" } }
      : null,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $queryRaw: async () => [],
    user: {
      findUnique: async () => state.user,
      findMany: async () => [
        {
          ...state.user,
          clients: [{ _count: { reports: 1 }, reports: [state.report] }],
        },
      ],
      count: async () => 2,
      aggregate: async () => ({ _sum: { totalCompletedReports: 1 } }),
    },
    billingPayment: { groupBy: async () => [] },
    client: {
      findUnique: async () => state.client,
      findFirst: async () => state.client,
      findMany: async () => [
        state.client,
        {
          ...state.client,
          id: "other",
          accountName: "Another client",
          metaAdAccountId: null,
          ga4PropertyId: null,
          gscSiteUrl: null,
        },
      ],
      count: async () => 2,
    },
    report: {
      findMany: async () => [state.report],
      findUnique: async () => state.report,
      count: async () => 1,
    },
    clientProviderConnection: { findMany: async () => [] },
    supportTicket: {
      count: async () => 1,
      findMany: async () => [
        {
          id: "ticket",
          subject: "Help reviewing a report",
          updatedAt: new Date("2026-11-29"),
          status: "OPEN",
          createdAt: new Date("2026-11-29"),
          name: "Example",
          email: "client@example.test",
          message: "Please help",
          user: { email: "owner@example.test", name: "Owner" },
        },
      ],
    },
    reportReminderCompletion: { findMany: async () => [] },
    reportingRoutineCompletion: { findMany: async () => [] },
    reportReminder: { findMany: async () => [], findUnique: async () => null },
    reportSchedule: { findMany: async () => [] },
    scheduledReportRun: { count: async () => 0 },
    agencyTemplate: { findMany: async () => [] },
  },
}));
vi.mock("@/lib/client-capacity", () => ({
  getClientCapacityUsage: async () => ({ activeClientCount: 2 }),
}));
vi.mock("@/lib/report-retention", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  purgeExpiredReportsForUser: async () => {},
}));
vi.mock("@/lib/visitor-geo", () => ({
  getVisitorCountryCode: async () => "US",
  isIndiaCountryCode: () => false,
  shouldShowTikTokForCurrentVisitor: async () => false,
}));
vi.mock("@/lib/subscription", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  isAdminEmail: () => true,
}));
vi.mock("@/lib/integrations-config", () => ({
  isGscConfigured: () => true,
  isGa4ApiConfigured: () => true,
  isMetaApiConfigured: () => true,
  isGoogleAdsApiConfigured: () => true,
  isTikTokApiConfigured: () => true,
}));
vi.mock("@/lib/meta-launch-scope", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  isLaunchPlatformEnabled: () => true,
}));
import { SiteThemeProvider } from "../site-theme-provider";
import { PricingCurrencyProvider } from "../pricing-currency-provider";
import { Nav } from "../nav";
import { SiteChromeFooter } from "../site-chrome-footer";
import { ToastProvider } from "../toast";
import Page0 from "@/app/(dashboard)/clients/page";
import Page1 from "@/app/(dashboard)/clients/new/page";
import Page2 from "@/app/(dashboard)/clients/[id]/page";
import Page3 from "@/app/(dashboard)/clients/[id]/reports/page";
import Page4, { generateMetadata as reportsMetadata } from "@/app/(dashboard)/reports/page";
import Page5 from "@/app/(dashboard)/account/page";
import Page6 from "@/app/(dashboard)/billing/page";
import Page7 from "@/app/(dashboard)/support/page";
import Page8 from "@/app/(dashboard)/clients/[id]/reminders/page";
import Page9 from "@/app/(dashboard)/clients/[id]/schedules/page";
import Page10, { generateMetadata as wizardMetadata } from "@/app/(dashboard)/clients/[id]/reports/new/page";
import Page11 from "@/app/(dashboard)/clients/[id]/reports/website/new/page";
import Page12 from "@/app/(dashboard)/admin/support/page";
import Page13 from "@/app/(dashboard)/admin/metrics/page";
import Page14 from "@/app/(dashboard)/performance/meta-ads/page";
import Page15 from "@/app/(dashboard)/performance/google-analytics/page";
import Page16 from "@/app/(dashboard)/performance/search-console/page";

import EditClientPage from "@/app/(dashboard)/clients/[id]/edit/page";
import DashboardRedirectPage from "@/app/dashboard/page";
import CopyPage from "@/app/(dashboard)/clients/[id]/reports/[reportId]/copy/page";
import { buildReportData } from "@/lib/nre/report-data";
import { buildShareReportData } from "@/lib/nre/share-report";
import Public0 from "@/app/page";
import Public1 from "@/app/pricing/page";
import Public2 from "@/app/about/page";
import Public3 from "@/app/how-it-works/page";
import Public4 from "@/app/contact/page";
import Public5 from "@/app/book-demo/page";
import Public6 from "@/app/case-studies/page";
import Public7 from "@/app/login/page";
import Public8 from "@/app/signup/page";
import Public9 from "@/app/forgot-password/page";
import Public10 from "@/app/reset-password/page";
import Public11 from "@/app/verify-email/page";
import Public12 from "@/app/privacy/page";
import Public13 from "@/app/terms/page";
import Public14 from "@/app/data-deletion/page";
import Public15 from "@/app/feedback/page";
import Public17 from "@/app/download/page";
import Public18 from "@/app/help/objectives/page";
import Public19 from "@/app/help/metrics/page";
import Public20 from "@/app/help/download/page";

it.each([
  [{}, "Report Desk"],
  [{ tab: "todo", client: "private" }, "Report Desk"],
  [{ q: "private" }, "Report library"],
  [{ resumeReport: "private" }, "Report library"],
  [{ tab: "library" }, "Report library"],
  [{ task: "create" }, "New report"],
  [{ tab: "automation" }, "Automate reports"],
  [{ tab: "scheduled" }, "Review drafts"],
  [{ tab: "archives" }, "Saved report copies"],
] as const)("names the Reports destination for %j", async (query, title) => {
  const meta = await reportsMetadata({ searchParams: Promise.resolve(query) });
  expect(meta.title).toBe(title);
  expect(meta.description).not.toContain("private");
});

it.each([
  [{}, "Create a report"],
  [{ resumeReport: "private" }, "Report options"],
  [{ automate: "WEEKLY" }, "Set up a report schedule"],
  [{ automate: "MONTHLY", scheduleId: "private" }, "Edit report schedule"],
] as const)("names the wizard destination for %j", async (query, title) => {
  const meta = await wizardMetadata({ searchParams: Promise.resolve(query) });
  expect(meta.title).toBe(title);
  expect(meta.description).not.toContain("private");
});

it("routes legacy website reports to the two website dashboards for the same client", async () => {
  const html = renderToStaticMarkup(await Page11({ params: Promise.resolve({ id: "client&test" }) }));
  expect(html).toContain("Start a website report");
  expect(html).toContain("/performance/google-analytics?client=client%26test");
  expect(html).toContain("/performance/search-console?client=client%26test");
  expect(html).not.toMatch(/TikTok|Google Ads|meta-ads/);
});

it("renders workspace and public routes with safe fixtures for palette review", async () => {
  state.user = {
    id: "owner",
    name: "Workspace owner",
    email: "owner@example.test",
    emailVerified: new Date("2026-01-01"),
    createdAt: new Date("2026-01-01"),
    planId: "professional",
    trialEndsAt: new Date("2026-12-10"),
    paidThrough: new Date("2099-01-01"),
    subscribedAt: new Date("2026-01-01"),
    trialReportsUsed: 0,
    agencyName: "Example Studio",
    reportBrandingMode: "hidden",
    reportRetentionDays: 30,
    defaultReportTemplate: "DARK",
    totalCompletedReports: 1,
    firstCompletedReportAt: new Date("2026-11-20"),
    firstReportDateEstimated: false,
    reportHistoryIncomplete: false,
    lastLoginAt: null,
    metaAdsEnabled: true,
    metaAccessToken: "fixture",
    metaConnectedName: "Selected profile",
    googleDriveEnabled: true,
    googleRefreshToken: "fixture",
    googleConnectedEmail: "drive@example.test",
    ga4Enabled: true,
    ga4RefreshToken: "fixture",
    ga4ConnectedEmail: "analytics@example.test",
    gscEnabled: true,
    gscRefreshToken: "fixture",
    gscConnectedEmail: "search@example.test",
    googleAdsEnabled: true,
    googleAdsRefreshToken: "fixture",
    googleAdsConnectedEmail: "ads@example.test",
    tiktokAdsEnabled: true,
    tiktokAccessToken: "fixture",
    tiktokConnectedName: "Selected profile",
    slackWebhookUrl: null,
    automationWebhookUrl: null,
  };
  state.client = {
    id: "client",
    userId: "owner",
    accountName: "Example client",
    currency: "USD",
    timezone: "America/New_York",
    monthlyBudget: 500,
    template: "DARK",
    createdAt: new Date("2026-11-01"),
    updatedAt: new Date("2026-11-28"),
    previousMonthDataUrl: null,
    previousMonthDataUpdatedAt: null,
    hasProviderConnections: false,
    providerConnections: [],
    metaAdAccountId: "act_123",
    metaAdAccountName: "Example ad account",
    ga4PropertyId: "12345",
    ga4PropertyName: "Client website",
    gscSiteUrl: "sc-domain:client.test",
    logoUrl: null,
    reports: [
      {
        createdAt: new Date("2026-11-28"),
        completedAt: new Date("2026-11-28"),
      },
    ],
    reportSchedules: [],
    reportReminder: null,
    reportingRoutines: [],
    routineAutomationLinks: [],
    lastReportSentAt: new Date("2026-11-25"),
  };
  state.report = {
    id: "report",
    clientId: "client",
    status: "COMPLETE",
    reportType: "WEEKLY",
    platform: "META",
    displayName: "Weekly — November 21 - November 27",
    createdAt: new Date("2026-11-28T15:00Z"),
    completedAt: new Date("2026-11-28T15:01Z"),
    weekStart: "11/21/2026",
    weekEnd: "11/27/2026",
    filePath: "private-fixture",
    fileName: "report.pptx",
    shareToken: "fixture",
    requiresApproval: false,
    client: state.client,
  };
  state.client.user = state.user;
  state.report.summaryJson = JSON.stringify(
    buildShareReportData(
      buildReportData({
        accountName: "Example client",
        currencySymbol: "$",
        timezone: "UTC",
        monthlyBudget: null,
        mtdDailyRows: [],
        reportType: "WEEKLY",
        now: new Date("2026-11-29T12:00Z"),
      }),
      new Map(),
      new Date("2026-11-29"),
    ),
  );
  const dir = process.env.NRE_VISUAL_AUDIT_DIR;
  if (dir) mkdirSync(dir, { recursive: true });
  const pages = [
    { name: "admin-templates", path: "/admin/templates", page: AdminTemplates },
    { name: "admin-login", path: "/admin/login", page: AdminLogin },
    { name: "public-light-preview", path: "/light-preview", page: LightPreview },
    { name: "client-edit", path: "/clients/client/edit", page: EditClientPage },
    {
      name: "dashboard-redirect",
      path: "/dashboard",
      page: DashboardRedirectPage,
    },
    {
      name: "report-editor",
      path: "/clients/client/reports/report/copy",
      page: CopyPage,
    },
    { name: "public-home", path: "/", page: Public0 },
    { name: "public-pricing", path: "/pricing", page: Public1 },
    { name: "public-about", path: "/about", page: Public2 },
    { name: "public-how-it-works", path: "/how-it-works", page: Public3 },
    { name: "public-contact", path: "/contact", page: Public4 },
    { name: "public-book-demo", path: "/book-demo", page: Public5 },
    { name: "public-case-studies", path: "/case-studies", page: Public6 },
    { name: "public-login", path: "/login", page: Public7 },
    { name: "public-signup", path: "/signup", page: Public8 },
    { name: "public-forgot-password", path: "/forgot-password", page: Public9 },
    { name: "public-reset-password", path: "/reset-password", page: Public10 },
    { name: "public-verify-email", path: "/verify-email", page: Public11 },
    { name: "public-privacy", path: "/privacy", page: Public12 },
    { name: "public-terms", path: "/terms", page: Public13 },
    { name: "public-data-deletion", path: "/data-deletion", page: Public14 },
    { name: "public-feedback", path: "/feedback", page: Public15 },
    { name: "public-download", path: "/download", page: Public17 },
    {
      name: "public-help-objectives",
      path: "/help/objectives",
      page: Public18,
    },
    { name: "public-help-metrics", path: "/help/metrics", page: Public19 },
    { name: "public-help-download", path: "/help/download", page: Public20 },

    { name: "clients", path: "/clients", page: Page0 },
    { name: "client-new", path: "/clients/new", page: Page1 },
    { name: "client-settings", path: "/clients/client", page: Page2 },
    { name: "client-history", path: "/clients/client/reports", page: Page3 },
    { name: "reports", path: "/reports", page: Page4 },
    { name: "reports-expanded", path: "/reports", page: Page4 },
    { name: "account", path: "/account", page: Page5 },
    { name: "billing", path: "/billing", page: Page6 },
    { name: "support", path: "/support", page: Page7 },
    { name: "reminders", path: "/clients/client/reminders", page: Page8 },
    { name: "schedules", path: "/clients/client/schedules", page: Page9 },
    { name: "wizard", path: "/clients/client/reports/new", page: Page10 },
    {
      name: "website-wizard",
      path: "/clients/client/reports/website/new",
      page: Page11,
    },
    { name: "admin-support", path: "/admin/support", page: Page12 },
    { name: "admin-metrics", path: "/admin/metrics", page: Page13 },
    { name: "meta", path: "/performance/meta-ads", page: Page14 },
    { name: "ga4", path: "/performance/google-analytics", page: Page15 },
    { name: "gsc", path: "/performance/search-console", page: Page16 },
  ];
  const errors: string[][] = [];
  const redirects = [];
  for (const item of pages) {
    state.path = item.path;
    try {
      const props = {
        params: Promise.resolve({ id: item.name === "wizard" ? "example-client" : "client", reportId: "report" }),
        searchParams: Promise.resolve(
          item.name === "reports-expanded" ? { tab: "todo", client: "client", setup: "1" } : {},
        ),
      };
      const raw = await (
        item.page as unknown as (pageProps: typeof props) => Promise<React.ReactNode>
      )(props);
      const resolveAsync = async (
        node: React.ReactNode,
      ): Promise<React.ReactNode> => {
        if (Array.isArray(node)) return Promise.all(node.map(resolveAsync));
        if (!React.isValidElement(node)) return node;
        const el = node as React.ReactElement<{ children?: React.ReactNode }>;
        if (
          typeof el.type === "function" &&
          el.type.constructor.name === "AsyncFunction"
        )
          return resolveAsync(
            await (
              el.type as unknown as (props: unknown) => Promise<React.ReactNode>
            )(el.props),
          );
        return el.props.children
          ? React.cloneElement(el, {
              children: await resolveAsync(el.props.children),
            })
          : el;
      };
      const content = await resolveAsync(raw);
      const html = renderToStaticMarkup(
        <SiteThemeProvider>
          <PricingCurrencyProvider initialVisitorCountryCode="US">
            <ToastProvider>
              {item.name.startsWith("public-") ? (
                <>{content}</>
              ) : (
                <div className="nre-app-shell flex min-h-screen flex-col">
                  <Nav />
                  <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
                    {content}
                  </main>
                </div>
              )}
              <SiteChromeFooter />
            </ToastProvider>
          </PricingCurrencyProvider>
        </SiteThemeProvider>,
      );
      expect(html.includes("whatsapp-float")).toBe(
        item.name.startsWith("public-"),
      );
      if (item.name === "reports-expanded") expect(html).toContain('id="maintenance-create"');
      if (item.name === "ga4") {
        expect(html).toContain("Across your websites");
        expect(html).toContain("Example client");
        expect(html).not.toContain("Loading website dashboard");
      }
      if (item.name === "public-pricing") expect(html).toMatch(/<h2[^>]*>Freelancer<\/h2>/);
      if (item.name === "reports" || item.name === "public-login") {
        expect(html).toMatch(/<footer[^>]*>[\s\S]*?<h2[^>]*>(Reports|Product)<\/h2>/);
      }
      if (dir)
        writeFileSync(
          `${dir}/${item.name}.html`,
          `<!doctype html><html data-site-theme="light" data-site-area="${item.name.startsWith("public-") ? "site" : "workspace"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="nre-brand-theme" style="font-family:Arial,sans-serif">` +
            html +
            "</body></html>",
        );
    } catch (error) {
      if (String(error).includes("redirect:"))
        redirects.push([item.name, String(error)]);
      else errors.push([item.name, String(error)]);
    }
  }
  if (dir)
    writeFileSync(
      `${dir}/results.json`,
      JSON.stringify(
        { routes: pages.map((p) => p.name), redirects, errors },
        null,
        2,
      ),
    );
  expect(errors).toEqual([]);
  expect(redirects).toEqual([
    ["admin-login", "Error: redirect:/admin"],
    ["public-light-preview", "Error: redirect:/"],
    ["client-edit", "Error: redirect:/clients/client#client-settings"],
    ["dashboard-redirect", "Error: redirect:/clients"],
    ["public-download", "Error: redirect:/help/download"],
    ["client-history", "Error: redirect:/reports?client=client"],
    ["reminders", "Error: redirect:/reports?tab=todo&client=client"],
    ["schedules", "Error: redirect:/reports/automation/Example%20client?client=client"],
  ]);
});
