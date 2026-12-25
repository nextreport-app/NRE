import { auth } from "@/lib/auth";
import { adminAccess } from "@/lib/admin-access";
import { TemplateReviewAccess } from "@/components/template-review-access";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TemplateConversionWorkspace } from "@/components/template-conversion-workspace";
export const metadata = {
  title: "Template requests (admin)",
  description: "Review and manage client template conversion requests.",
  robots: { index: false, follow: false },
};
export default async function TemplateReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ request?: string }>;
}) {
  const session = await auth();
  const params = await searchParams;
  const requestId =
    typeof params.request === "string" && params.request.length <= 120
      ? params.request
      : undefined;
  const callback = `/admin/templates${requestId ? `?request=${encodeURIComponent(requestId)}` : ""}`;
  if (!session?.user?.email)
    redirect(`/admin/login?callbackUrl=${encodeURIComponent(callback)}`);
  const access = await adminAccess(session);
  if (access !== "allowed")
    return (
      <TemplateReviewAccess
        email={session.user.email}
        returnTo={callback}
        needsVerification={access === "unverified"}
      />
    );
  return (
    <div className="nre-account-page mx-auto max-w-3xl">
      <Link
        href="/admin"
        className="mb-4 inline-flex text-sm font-semibold text-dash-accent"
      >
        ← Admin workspace
      </Link>
      <h1 className="mb-3 text-2xl font-bold">Template conversion queue</h1>
      <p className="mb-5 text-sm text-dash-ink-secondary">
        Convert the source deck offline, validate the mapped version, review
        sample reports, then publish. Uploads alone never become selectable
        designs.
      </p>
      <TemplateConversionWorkspace admin focusRequestId={requestId} />
    </div>
  );
}
