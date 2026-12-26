import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { adminAccess } from "@/lib/admin-access";
import { TemplateReviewAccess } from "@/components/template-review-access";
export const metadata = {
  title: "Admin workspace",
  description: "Manage subscriptions, support requests, templates and product metrics.",
  robots: { index: false, follow: false },
};
export default async function AdminPage() {
  const session = await auth();
  if (!session?.user?.email) redirect("/admin/login");
  const access = await adminAccess(session);
  if (access !== "allowed")
    return (
      <TemplateReviewAccess
        email={session.user.email}
        returnTo="/admin"
        needsVerification={access === "unverified"}
      />
    );
  const areas = [
    { title: "Subscriptions & payments", text: "See confirmed purchases, paid plans and payment email status.", href: "/admin/subscriptions", action: "View subscription payments" },
    {
      title: "Template requests",
      text: "Review uploads from all users, manage conversions and approve report templates.",
      href: "/admin/templates",
      action: "Open template requests",
    },
    {
      title: "Support requests",
      text: "Review customer tickets, download evidence, and close or reopen requests.",
      href: "/admin/support",
      action: "Open support requests",
    },
    {
      title: "Product metrics",
      text: "Review signups, activation and report activity across NextReport.",
      href: "/admin/metrics",
      action: "View product metrics",
    },
    { title: "Site speed", text: "Compare mobile and desktop timings with server response times.", href: "/admin/performance", action: "View site speed" },
  ];
  return (
    <div className="nre-account-page mx-auto max-w-4xl">
      <h1 className="text-2xl font-bold text-dash-ink">Admin workspace</h1>
      <p className="mt-2 text-sm text-dash-ink-secondary">
        Signed in as <strong className="break-all">{session.user.email}</strong>
      </p>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {areas.map((area) => (
          <section
            key={area.href}
            className="flex flex-col rounded-xl border border-dash-border bg-dash-card p-5"
          >
            <h2 className="text-lg font-semibold">{area.title}</h2>
            <p className="mb-5 mt-2 text-sm leading-relaxed text-dash-ink-secondary">
              {area.text}
            </p>
            <Link
              href={area.href}
              className="nre-account-primary mt-auto inline-flex min-h-11 items-center justify-center rounded-lg bg-dash-accent px-4 py-2 text-sm font-semibold text-white"
            >
              {area.action} →
            </Link>
          </section>
        ))}
      </div>
    </div>
  );
}
