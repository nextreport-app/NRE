"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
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
    search = usePerformanceSearch(),
    root = useRef<HTMLDivElement>(null),
    toggle = useRef<HTMLButtonElement>(null);
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === pathname + search;
  const setOpen = (value: boolean) =>
    setOpenFor(value ? pathname + search : null);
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
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const panel = root.current?.querySelector<HTMLElement>(
        "#performance-dashboard-menu",
      );
      if (!panel || !root.current) return;
      panel.style.left = "0px";
      const rect = panel.getBoundingClientRect();
      panel.style.left = `${Math.max(16, Math.min(rect.left, window.innerWidth - rect.width - 16)) - rect.left}px`;
    };
    place();
    window.addEventListener("resize", place);
    const dismiss = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpenFor(null);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className="nre-performance-menu relative inline-flex shrink-0 items-center"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setOpen(false);
          toggle.current?.focus();
        }
        if (e.key === "ArrowDown" && e.target === toggle.current) {
          e.preventDefault();
          setOpen(true);
          requestAnimationFrame(() =>
            root.current
              ?.querySelector<HTMLAnchorElement>("[data-performance-dest]")
              ?.focus(),
          );
        }
      }}
    >
      <Link
        href={current ? performanceHref(pathname, search) : last}
        aria-current={current ? "page" : undefined}
        className={`border-b-2 pb-[2px] ${current ? "border-dash-accent font-medium" : "border-transparent"} hover:text-dash-accent`}
      >
        {label}
      </Link>
      <button
        ref={toggle}
        type="button"
        aria-label="Choose performance dashboard"
        aria-expanded={open}
        aria-controls="performance-dashboard-menu"
        onClick={() => setOpen(!open)}
        className="ml-1 inline-flex h-8 w-7 items-center justify-center rounded-md text-dash-ink hover:bg-dash-card focus-visible:outline-2 focus-visible:outline-dash-accent"
      >
        <svg
          aria-hidden="true"
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <nav
          id="performance-dashboard-menu"
          aria-label="Performance dashboards"
          className="nre-performance-menu-panel absolute left-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-dash-border bg-dash-card p-1.5 shadow-lg"
        >
          {performanceDestinations.map((d) => (
            <Link
              data-performance-dest
              key={d.key}
              href={performanceHref(
                d.href,
                current ? search : (last.split("?")[1] ?? ""),
              )}
              aria-current={pathname === d.href ? "page" : undefined}
              onClick={() => setOpen(false)}
              className="block rounded-lg px-3 py-2.5 text-dash-ink hover:bg-dash-bg focus-visible:outline-2 focus-visible:outline-dash-accent"
            >
              <span className="block text-sm font-semibold">{d.label}</span>
              <span className="mt-0.5 block text-xs text-dash-ink-secondary">
                {d.description}
              </span>
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
