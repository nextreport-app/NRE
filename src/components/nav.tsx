"use client";
import { PerformanceMenu } from "./performance-menu";
import { HeaderPopover, DropdownArrow } from "./header-popover";
import { HeaderNotifications } from "./header-notifications";
import { BrandWordmark } from "./brand-wordmark";
import Link from "./intent-link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useSiteCopy } from "@/hooks/use-site-copy";
export function Nav({ admin = false }: { admin?: boolean }) {
  const { data: session } = useSession(),
    pathname = usePathname(),
    { dashboard: d } = useSiteCopy();
  const name =
    session?.user?.name?.trim() || session?.user?.email || d.navAccount;
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const reportContext=/^\/clients\/[^/]+\/(?:reports(?:\/|$)|schedules(?:\/|$))/.test(pathname);
  const active=(href:string)=>href==="/"?pathname==="/":href==="/reports"?reportContext||pathname==="/reports"||pathname.startsWith("/reports/"):href==="/clients"?!reportContext&&(pathname==="/clients"||pathname.startsWith("/clients/")):pathname===href||pathname.startsWith(href+"/");
  const item = (href: string, label: string) => (
    <Link
      key={href}
      href={href}
      aria-current={active(href) ? "page" : undefined}
      className="nre-header-menu-item"
    >
      {label}
    </Link>
  );
  return (
    <header className="nre-dash-nav nre-workspace-header border-b border-dash-border">
      <div className="nre-header-inner">
        <Link
          href="/"
          prefetch={false}
          className="nre-header-brand"
          aria-label="NextReport home"
        >
          <BrandWordmark className="h-7 w-auto text-dash-ink" />
        </Link>
        <nav aria-label="Main navigation" className="nre-primary-nav">
          {(
            [
              { href: "/", label: d.navHome },
              { href: "/clients", label: d.navClients },
            ] as const
          ).map((link) => (
            <Link
              key={link.href}
              href={link.href}
              prefetch={link.href === "/" ? false : undefined}
              aria-current={active(link.href) ? "page" : undefined}
              className="nre-top-link"
            >
              {link.label}
            </Link>
          ))}
          <Link href="/compass" aria-current={active("/compass") ? "page" : undefined} className="nre-top-link">Compass</Link>
          <PerformanceMenu label={d.navOverview} userId={session?.user?.id} />
          <Link
            href="/reports"
            aria-current={active("/reports") ? "page" : undefined}
            className="nre-top-link"
          >
            {d.navReports}
          </Link>
        </nav>
        <div className="nre-header-account-area">
          {session?.user?.id && <HeaderNotifications key={session.user.id} />}
          <HeaderPopover
            id="header-account-menu"
            label={`Account menu for ${name}`}
            className="nre-header-account"
            trigger={
              <>
                <span className="nre-header-avatar" aria-hidden="true">
                  {initials}
                </span>
                <span className="nre-header-account-name">{name}</span>
                <DropdownArrow />
              </>
            }
          >
            <div className="nre-header-identity">
              <strong>{name}</strong>
              {session?.user?.email && <span>{session.user.email}</span>}
            </div>
            <nav aria-label="Account and help">
              {item("/account", "Account settings")}
              {item("/billing", d.navBilling)}
              {item("/support", d.navSupport)}
              {item("/pricing", d.navPricing)}
              {item("/help/download", d.navCsvGuide)}
              {admin && item("/admin", "Admin")}
            </nav>
            <div className="nre-header-signout">
              <button
                type="button"
                onClick={() => signOut({ callbackUrl: "/login" })}
                title={d.navSignOutTitle}
                className="nre-header-menu-item"
              >
                {d.navSignOut}
              </button>
            </div>
          </HeaderPopover>
        </div>
      </div>
    </header>
  );
}
