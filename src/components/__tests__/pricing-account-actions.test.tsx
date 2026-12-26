import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SiteThemeProvider } from "../site-theme-provider";
import PricingPage from "@/app/pricing/page";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), user: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ cookie: "session=fixture" }) }));
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.user } } }));
vi.mock("../currency-pricing", () => ({ CurrencyPricing: ({ managePlan }: { managePlan: boolean }) => <div data-manage-plan={String(managePlan)} /> }));
vi.mock("../public-nav", () => ({ PublicNav: () => null }));
vi.mock("../pricing-currency-banner", () => ({ PricingCurrencyBanner: () => null }));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ user: { id: "owner", email: "owner@example.test" } });
  mocks.user.mockResolvedValue({ email: "owner@example.test", emailVerified: new Date(), planId: "trial", trialEndsAt: new Date("2099-01-01"), paidThrough: null });
});
it("shows billing management for active paid access instead of starting another checkout", async () => {
  mocks.user.mockResolvedValue({ email: "owner@example.test", emailVerified: new Date(), planId: "starter", trialEndsAt: new Date("2020-01-01"), paidThrough: new Date("2099-01-01") });
  expect(renderToStaticMarkup(<SiteThemeProvider>{await PricingPage()}</SiteThemeProvider>)).toContain('data-manage-plan="true"');
});
it("keeps subscription choices available to trial accounts", async () => {
  expect(renderToStaticMarkup(<SiteThemeProvider>{await PricingPage()}</SiteThemeProvider>)).toContain('data-manage-plan="false"');
});
it("does not query private account details for anonymous visitors", async () => {
  mocks.auth.mockResolvedValue(null);
  expect(renderToStaticMarkup(<SiteThemeProvider>{await PricingPage()}</SiteThemeProvider>)).toContain('data-manage-plan="false"');
  expect(mocks.user).not.toHaveBeenCalled();
});
