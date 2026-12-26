"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
export function AdminSectionNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin sections" className="mb-6 flex flex-wrap gap-2">
      {[
        ["/admin", "Overview"],
        ["/admin/templates", "Template requests"],
        ["/admin/support", "Support tickets"],
        ["/admin/subscriptions", "Subscriptions & payments"],
        ["/admin/metrics", "Product metrics"],
        ["/admin/performance", "Site speed"],
      ].map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          className={`inline-flex min-h-11 items-center rounded-lg border px-3 py-2 text-sm font-semibold ${pathname === href ? "border-dash-accent bg-dash-accent text-white nre-account-primary" : "border-dash-border bg-dash-card text-dash-ink"}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
