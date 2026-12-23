import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SITE_LOCALES, type SiteLocaleId } from "@/lib/site-theme";
import { marketingCopy } from "@/lib/marketing-i18n";
import { HeroSection } from "../home/hero-section";

const theme = vi.hoisted(() => ({ locale: "en" as SiteLocaleId }));
vi.mock("../site-theme-provider", () => ({ useSiteTheme: () => theme }));

it.each(SITE_LOCALES.filter(locale => locale.id !== "en"))("renders the translated $id headline instead of the inherited English accent", ({ id }) => {
  theme.locale = id;
  const html = renderToStaticMarkup(<HeroSection loggedIn={false} />);
  const heading = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1];
  expect(heading).toBe(marketingCopy(id).heroHeadline);
  expect(heading).not.toContain("client reports in minutes");
});

it("keeps the approved English headline, subtext and trial link", () => {
  theme.locale = "en";
  const html = renderToStaticMarkup(<HeroSection loggedIn={false} />);
  expect(html).toContain("client reports in minutes.");
  expect(html).toContain("Create client-ready Meta Ads reports, keep reporting deadlines under control, and explain performance with evidence.");
  expect(html).toContain('href="/signup"');
});
