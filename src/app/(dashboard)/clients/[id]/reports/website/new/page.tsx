import { WebsiteDashboardLinks } from "@/components/website-dashboard-links";

export const metadata = {
  title: "Start a website report",
  description: "Choose Google Analytics 4 or Search Console to start a website report.",
};

export default async function WebsiteReport({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <section className="mx-auto max-w-xl space-y-4 rounded-lg border border-dash-border bg-dash-card p-6">
      <h1 className="text-xl font-semibold text-dash-ink">Start a website report</h1>
      <p className="text-sm text-dash-ink-secondary">
        Choose Google Analytics 4 for traffic and engagement or Search Console for
        search clicks and rankings. Apply a date range in the dashboard, then create your report.
      </p>
      <WebsiteDashboardLinks clientId={id} />
    </section>
  );
}
