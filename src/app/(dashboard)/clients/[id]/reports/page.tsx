import { redirect, notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Keep saved links working while using one report library for every entry point. */
export default async function ClientAllReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    page?: string;
    type?: string;
    from?: string;
    to?: string;
    return?: string;
    resumeReport?: string;
  }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const session = await auth();
  if (!session?.user?.id) notFound();
  const client = await prisma.client.findUnique({
    where: { id },
    select: { id: true, userId: true },
  });
  if (!client || client.userId !== session.user.id) notFound();
  const query = new URLSearchParams({ client: id });
  for (const key of ["page", "type", "from", "to"] as const)
    if (sp[key]) query.set(key, sp[key]);
  if (
    sp.return === "generate" &&
    sp.resumeReport &&
    /^[a-z0-9-]+$/i.test(sp.resumeReport)
  )
    query.set("resumeReport", sp.resumeReport);
  return redirect(`/reports?${query}`);
}
