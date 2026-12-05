import Link from "next/link";
const platforms = [
  { key: "social", href: "/performance/social", label: "Social Performance" },
  {
    key: "meta",
    href: "/performance/meta-ads",
    label: "Meta Ads",
  },
  {
    key: "website",
    href: "/performance/google-analytics",
    label: "Website Traffic (GA4)",
  },
  {
    key: "seo",
    href: "/performance/search-console",
    label: "Google Search Console",
  },
  {
    key: "revenue",
    href: "/performance/revenue",
    label: "Campaign-to-revenue",
  },
] as const;

function PlatformIcon({
  platform,
}: {
  platform: "meta" | "website" | "seo" | "social" | "revenue";
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {platform === "revenue" ? (
        <>
          <path d="M4 5h16M7 5v6l5 5 5-5V5M12 16v5" />
          <path d="m9 19 3 2 3-2" />
        </>
      ) : platform === "social" ? (
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21v-2a8 8 0 0 1 16 0v2M3 4l2 2m16-2-2 2" />
        </>
      ) : platform === "meta" ? (
        <>
          <path d="M4 10h4l11-5v14L8 15H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z" />
          <path d="m5 15 2 6h3l-2-6M15 7v10M22 10v4" />
        </>
      ) : platform === "website" ? (
        <>
          <path d="M4 19V5M4 19h16" />
          <path d="M8 15v-3m5 3V8m5 7V4" />
        </>
      ) : (
        <>
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m16 16 5 5M7 12l3-3 2 2 2-3" />
        </>
      )}
    </svg>
  );
}

export function OverviewNavigation({
  current,
  clientId,
}: {
  current: "meta" | "website" | "seo" | "social" | "revenue";
  clientId?: string;
}) {
  return (
    <nav aria-label="Performance type" className="nre-platform-navigation">
      {platforms.map(({ key, href, label }) => (
        <Link
          key={key}
          href={
            clientId && key !== "social"
              ? `${href}?client=${encodeURIComponent(clientId)}`
              : href
          }
          aria-label={label}
          aria-current={current === key ? "page" : undefined}
          className="nre-dashboard-entry"
        >
          <span className="nre-dashboard-entry-top">
            <span className="nre-platform-icon" aria-hidden="true">
              <PlatformIcon platform={key} />
            </span>
            <span className="nre-dashboard-entry-title">{label}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}
