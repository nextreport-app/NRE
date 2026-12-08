import { notFound, redirect } from "next/navigation";
import { prisma } from "./prisma";
import { performanceClientSlugs } from "./performance-client-slug";
/** Resolve human-readable wizard URLs within the signed-in owner's clients only. */
export async function resolveReportWizardClient(
  userId: string,
  token: string,
  params: Record<string, string | undefined>,
) {
  const clients = await prisma.client.findMany({
    where: { userId },
    select: { id: true, accountName: true },
  });
  const slugs = performanceClientSlugs(clients);
  const client = clients.find(
    (c) => c.id === token || slugs.get(c.id) === token,
  );
  if (!client) notFound();
  const slug = slugs.get(client.id)!;
  if (token !== slug) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params))
      if (value) query.set(key, value);
    redirect(
      `/clients/${encodeURIComponent(slug)}/reports/new${query.size ? `?${query}` : ""}`,
    );
  }
  return client.id;
}
