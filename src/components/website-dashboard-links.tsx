import Link from "next/link";

export function WebsiteDashboardLinks({ clientId }: { clientId: string }) {
  const query = new URLSearchParams({ client: clientId });
  return (
    <nav aria-label="Website dashboards" className="mt-4 flex flex-wrap gap-3">
      <Link href={`/performance/google-analytics?${query}`} className="nre-report-action-primary">
        Open Google Analytics 4
      </Link>
      <Link href={`/performance/search-console?${query}`} className="nre-report-action-secondary">
        Open Search Console
      </Link>
    </nav>
  );
}
