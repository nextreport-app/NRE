"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useSiteCopy } from "@/hooks/use-site-copy";
const LINK_HREFS = [
  { href: "/", key: "navHome" as const, hideOnMobile: true },
  { href: "/clients", key: "navClients" as const, hideOnMobile: false },
  {
    href: "/performance/meta-ads",
    key: "navOverview" as const,
    hideOnMobile: false,
  },
  { href: "/reports", key: "navReports" as const, hideOnMobile: false },
  { href: "/account", key: "navAccount" as const, hideOnMobile: false },
  { href: "/billing", key: "navBilling" as const, hideOnMobile: false },
  { href: "/support", key: "navSupport" as const, hideOnMobile: false },
  { href: "/pricing", key: "navPricing" as const, hideOnMobile: true },
  { href: "/help/download", key: "navCsvGuide" as const, hideOnMobile: true },
];

/** Active-page match: exact for "/", prefix for everything else (so /clients/abc still highlights "My Clients"). */
function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (
    href === "/performance/meta-ads" &&
    ["/performance/google-analytics", "/performance/search-console"].includes(
      pathname,
    )
  )
    return true;
  return pathname === href || pathname.startsWith(href + "/");
}

export function Nav({ admin = false }: { admin?: boolean }) {
  const { data: session } = useSession();
  const pathname = usePathname();
  const { dashboard: d } = useSiteCopy();

  return (
    <header className="nre-dash-nav border-b border-dash-border">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 no-underline"
        >
          <img
            src="/logo.png"
            alt="NextReport logo"
            className="block h-10 w-10"
          />
          <span
            className="text-[20px] font-bold tracking-[-0.3px] text-dash-ink"
            style={{ fontFamily: "var(--font-inter), sans-serif" }}
          >
            NextReport
          </span>
        </Link>
        <div className="flex flex-wrap min-w-0 basis-full flex-1 items-center justify-start md:basis-auto md:justify-start gap-x-3 gap-y-2 text-[14px] sm:gap-x-4">
          {LINK_HREFS.map((link) => {
            const active = isActive(pathname, link.href);
            const label = d[link.key];
            return (
              <Link
                key={link.href}
                href={link.href}
                title={
                  link.href === "/performance/meta-ads"
                    ? "Monitor Meta Ads, GA4 and SEO across clients"
                    : link.href === "/reports"
                      ? "Reports and scheduled drafts across all clients"
                      : link.href === "/clients"
                        ? "Choose a client and start a task"
                        : undefined
                }
                aria-current={active ? "page" : undefined}
                className={
                  "shrink-0 " +
                  (link.hideOnMobile ? "hidden md:inline " : "") +
                  (active
                    ? "border-b-2 border-dash-accent pb-[2px] font-medium text-dash-ink"
                    : "border-b-2 border-transparent pb-[2px] hover:text-dash-ink")
                }
              >
                {label}
              </Link>
            );
          })}
          {admin && (
            <Link
              href="/admin"
              aria-current={pathname.startsWith("/admin") ? "page" : undefined}
              className="shrink-0 font-semibold text-dash-accent"
            >
              Admin
            </Link>
          )}
          {session?.user?.email && (
            <span
              className="sr-only"
              title={session.user.email}
            >
              {session.user.email}
            </span>
          )}
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: "/login" })}
            className="ml-1 shrink-0 rounded-full border border-dash-border px-3 py-1.5 text-[13px] font-medium text-dash-ink hover:bg-dash-card sm:text-[14px]"
            title={d.navSignOutTitle}
          >
            {d.navSignOut}
          </button>
        </div>
      </div>
    </header>
  );
}
