import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect, notFound } from "next/navigation";
import { performanceClientSlugs } from "./performance-client-slug";
export async function resolvePerformanceClient(
  path: string,
  params: Record<string, string | undefined>,
) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const token = params.client ?? params.contextClient;
  if (!token) return "";
  const clients = await prisma.client.findMany({
    where: { userId: session.user.id },
    select: { id: true, accountName: true },
  });
  const slugs = performanceClientSlugs(clients);
  const client = clients.find(
    (c) => c.id === token || slugs.get(c.id) === token,
  );
  if (!client) notFound();
  const slug = slugs.get(client.id)!;
  if (params.client !== slug || params.contextClient) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params))
      if (value && key !== "client" && key !== "contextClient")
        query.set(key, value);
    query.set("client", slug);
    redirect(`${path}?${query}`);
  }
  return client.id;
}
