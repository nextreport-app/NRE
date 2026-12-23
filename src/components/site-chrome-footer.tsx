"use client";

import { DEFERRED_PLATFORMS_SHORT } from "@/lib/meta-launch-scope";
import { BrandWordmark } from "@/components/brand-wordmark";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { WhatsAppButton } from "@/components/whatsapp-button";
import { SocialLinksFooter } from "@/components/social-links";
import { FooterLinkColumn } from "@/components/footer-link-column";
import { themeAreaForPath } from "@/lib/site-theme";
import { SiteThemeControls } from "@/components/site-theme-controls";
import { BETA_HIDE_PRICING } from "@/lib/beta";
import {
  FOOTER_COMPANY_LINKS,
  FOOTER_LEGAL_LINKS,
  FOOTER_PRODUCT_LINKS,
  SUPPORT_EMAIL,
  filterBetaLinks,
} from "@/lib/site-links";
import { useSiteCopy } from "@/hooks/use-site-copy";

export function SiteChromeFooter() {
  const pathname = usePathname();
  const { marketing, footer, dashboard, linkLabel } = useSiteCopy();
  const workspace = themeAreaForPath(pathname ?? "/") === "workspace";

  if (pathname?.startsWith("/r/")) return null;

  const productLinks = filterBetaLinks(FOOTER_PRODUCT_LINKS, BETA_HIDE_PRICING).map((link) => ({
    href: link.href,
    label: linkLabel(link.href, link.label),
  }));
  const companyLinks = FOOTER_COMPANY_LINKS.map((link) => ({
    href: link.href,
    label: linkLabel(link.href, link.label),
  }));
  const legalLinks = FOOTER_LEGAL_LINKS.map((link) => ({
    href: link.href,
    label: linkLabel(link.href, link.label),
  }));
  const workspaceLinks = [
    { href: "/clients", label: dashboard.navClients },
    { href: "/reports", label: "Report Desk" },
    { href: "/reports?tab=library", label: "Report library" },
    { href: "/reports?tab=automation", label: "Automate reports" },
    { href: "/compass", label: "Compass" },
  ];
  const accountLinks = [
    { href: "/account", label: dashboard.navAccount },
    { href: "/billing", label: dashboard.navBilling },
    { href: "/support", label: dashboard.navSupport },
    { href: "/help/download", label: dashboard.navCsvGuide },
    { href: "/help/metrics", label: linkLabel("/help/metrics", "Metric guide") },
  ];

  return (
    <>
      <footer className="site-footer nre-colored-footer border-t border-navy-border bg-navy">
        <div className="nre-footer-main mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
          <div className="nre-footer-grid">
            <div className="nre-footer-brand">
              <Link href="/" prefetch={false} className="inline-block">
                <BrandWordmark className="h-7 w-auto text-ink" />
              </Link>
              <p className="mt-3 max-w-xs text-sm leading-relaxed text-ink-muted">{marketing.brandTagline}</p>
              {!workspace && <p className="mt-2 text-xs text-ink-muted">{DEFERRED_PLATFORMS_SHORT}</p>}
              <div className="nre-footer-contact">
                <span className="sr-only">{footer.connect}: </span>
                <a href={`mailto:${SUPPORT_EMAIL}`} className="text-sm text-ink-muted transition-colors hover:text-ink">{SUPPORT_EMAIL}<svg aria-hidden="true" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.4" className="ml-1 inline-block align-middle"><path d="M4 12 12 4M4 4h8v8"/></svg></a>
              </div>
            </div>

            <FooterLinkColumn title={workspace ? dashboard.navReports : footer.product} links={workspace ? workspaceLinks : productLinks} />
            <FooterLinkColumn title={workspace ? `${dashboard.navAccount} & ${dashboard.navSupport}` : footer.company} links={workspace ? accountLinks : companyLinks} />
            <FooterLinkColumn title={footer.legal} links={legalLinks} />
          </div>
        </div>
        <div className="nre-footer-bottom">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="nre-footer-utility-row">
              <SocialLinksFooter />
              <SiteThemeControls />
            </div>
            <div className="nre-footer-fineprint">
              <p className="text-xs text-ink-muted">{footer.copyright}</p>
              <p className="nre-footer-disclaimer text-[11px] leading-relaxed text-ink-muted/90">
                Meta and Google are trademarks of their respective owners. NextReport is not
                affiliated with Meta Platforms, Inc. or Google LLC.
              </p>
            </div>
          </div>
        </div>
      </footer>
      {themeAreaForPath(pathname ?? "/") === "site" && <WhatsAppButton />}
    </>
  );
}
