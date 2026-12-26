import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildReportBrandingSettings } from "@/lib/report-branding";
import { previousCompleteMonth } from "@/lib/nre/report-period-selection";
import { monthSchema } from "@/lib/performance-reports/monthly";
import { evidenceForMonth } from "@/lib/performance-reports/evidence-store";
import { monthlyOptions } from "@/lib/performance-reports/monthly-sources";
import { MonthlyBuilder, MonthPicker } from "@/components/monthly-builder";

export const metadata = {
  title: "Unified monthly client report",
  description:
    "Combine saved results from Meta Ads, GA4 and Search Console into one private client report.",
};
export default async function NewMonthlyReport({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { id } = await params;
  const owner = await prisma.client.findFirst({
    where: { id, userId: session.user.id },
    select: { timezone: true, accountName: true },
  });
  if (!owner) notFound();
  const max = previousCompleteMonth(new Date(), owner.timezone).startIso.slice(
    0,
    7,
  );
  const month = (await searchParams).month ?? max;
  const valid = monthSchema.safeParse(month).success && month <= max;
  const bundle = valid
    ? await monthlyOptions(session.user.id, id, month)
    : null;
  const notes = bundle ? await evidenceForMonth(bundle.client, month) : [];
  return (
    <div className="mx-auto max-w-5xl space-y-6 text-dash-ink">
      <Link
        href="/reports?task=create"
        className="text-sm font-semibold text-dash-accent"
      >
        ← Choose another client
      </Link>
      <header>
        <p className="text-sm font-semibold text-dash-accent">
          {owner.accountName}
        </p>
        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">
          Unified monthly client report
        </h1>
        <p className="mt-2 text-dash-ink-secondary">
          Combine two or three saved reports for the same full calendar month.
          Review the figures before creating a private copy.{" "}
          <Link className="font-semibold text-dash-accent underline" href={`/clients/${encodeURIComponent(id)}/schedules`}>Schedule a monthly draft from connected sources →</Link>
        </p>
      </header>
      <MonthPicker key={id + month} month={valid ? month : max} max={max}>
        {bundle ? (
          <MonthlyBuilder
            notesAvailable={notes}
            key={id + month}
            clientId={id}
            client={owner}
            month={month}
            range={bundle.range}
            options={bundle.options}
            branding={buildReportBrandingSettings(bundle.client.user)}
          />
        ) : (
          <p role="alert">
            Choose a complete month up to {max} in {owner.timezone}.
          </p>
        )}
      </MonthPicker>
    </div>
  );
}
