import { auth } from "@/lib/auth";
import { isAdminEmail } from "@/lib/subscription";
import { notFound } from "next/navigation";
import { TemplateConversionWorkspace } from "@/components/template-conversion-workspace";
export const metadata = {
  title: "Template conversion queue",
  robots: { index: false, follow: false },
};
export default async function TemplateReviewPage() {
  const session = await auth();
  if (!session?.user?.email || !isAdminEmail(session.user.email)) notFound();
  return (
    <div className="nre-account-page mx-auto max-w-3xl">
      <h1 className="mb-3 text-2xl font-bold">Template conversion queue</h1>
      <p className="mb-5 text-sm text-dash-ink-secondary">
        Convert the source deck offline, validate the mapped version, review
        sample reports, then publish. Uploads alone never become selectable
        designs.
      </p>
      <TemplateConversionWorkspace admin />
    </div>
  );
}
