"use client";
import Link from "next/link";
import { HeaderPopover, DropdownArrow } from "./header-popover";
import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { usePerformanceSearch } from "@/hooks/use-performance-navigation";
import {
  performanceDestinations,
  performanceHref,
  safePerformanceHref,
} from "@/lib/performance-navigation";
const subscribeRemembered = (callback: () => void) => {
  window.addEventListener("nextreport:performance-remembered", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("nextreport:performance-remembered", callback);
    window.removeEventListener("storage", callback);
  };
};
export function PerformanceMenu({
  label,
  userId,
}: {
  label: string;
  userId?: string;
}) {
  const pathname = usePathname(),
    search = usePerformanceSearch();
  const last = useSyncExternalStore(
    subscribeRemembered,
    () => {
      try {
        return userId
          ? (safePerformanceHref(
              localStorage.getItem(`nre:performance:last:${userId}`),
            ) ?? "/performance/meta-ads")
          : "/performance/meta-ads";
      } catch {
        return "/performance/meta-ads";
      }
    },
    () => "/performance/meta-ads",
  );
  const current = performanceDestinations.some((d) => d.href === pathname);
  useEffect(() => {
    if (!userId || !current) return;
    try {
      localStorage.setItem(
        `nre:performance:last:${userId}`,
        performanceHref(pathname, window.location.search),
      );
      window.dispatchEvent(new Event("nextreport:performance-remembered"));
    } catch {
      /* Navigation works without browser storage. */
    }
  }, [userId, pathname, search, current]);
  return (
    <HeaderPopover
      id="performance-dashboard-menu"
      label="Choose performance dashboard"
      className="nre-performance-menu"
      trigger={<DropdownArrow />}
      leading={
        <Link
          href={current ? performanceHref(pathname, search) : last}
          aria-current={current ? "page" : undefined}
          className="nre-header-performance-link"
        >
          {label}
        </Link>
      }
    >
      <nav aria-label="Performance dashboards">
        {performanceDestinations.map((d) => (
          <Link
            data-performance-dest
            key={d.key}
            href={performanceHref(
              d.href,
              current ? search : (last.split("?")[1] ?? ""),
            )}
            aria-current={pathname === d.href ? "page" : undefined}
            className="nre-header-menu-item"
          >
            <span>{d.label}</span>
            <small>{d.description}</small>
          </Link>
        ))}
      </nav>
    </HeaderPopover>
  );
}
