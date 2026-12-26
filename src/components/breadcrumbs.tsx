import Link from "@/components/intent-link";
/** Visible hierarchy matching the page's BreadcrumbList JSON-LD. */
export function Breadcrumbs({ current }: { current: string }) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="mb-5 flex items-center justify-center gap-2 text-xs text-ink-muted"
    >
      <Link href="/" className="max-md:inline-flex max-md:min-h-11 max-md:items-center underline underline-offset-4">
        Home
      </Link>
      <span aria-hidden="true">/</span>
      <span aria-current="page">{current}</span>
    </nav>
  );
}
