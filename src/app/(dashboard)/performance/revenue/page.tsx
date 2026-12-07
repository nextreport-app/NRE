import { redirect } from "next/navigation";

export default async function RevenuePage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string }>;
}) {
  const { client } = await searchParams;
  redirect(
    `/performance/meta-ads${client ? `?client=${encodeURIComponent(client)}` : ""}`,
  );
}
