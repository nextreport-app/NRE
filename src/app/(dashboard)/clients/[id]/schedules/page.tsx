import {automationHref} from "@/lib/report-schedules/navigation";
import { redirect, notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
export default async function ClientSchedulesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const client = await prisma.client.findFirst({
    where: { id, userId: session.user.id },
    select: { id: true, accountName: true },
  });
  if (!client) notFound();
  redirect(automationHref(client.id,client.accountName));
}
