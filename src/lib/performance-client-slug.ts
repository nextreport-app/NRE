export function performanceClientSlugs(
  clients: { id: string; accountName: string }[],
) {
  const base = (name: string) =>
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "client";
  const counts = new Map<string, number>();
  for (const c of clients) {
    const s = base(c.accountName);
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  const reserved = new Set(clients.map((c) => c.id));
  const used = new Set<string>();
  return new Map(
    [...clients]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((c) => {
        let slug = base(c.accountName);
        if (counts.get(slug) !== 1 || reserved.has(slug)) slug += `-${c.id}`;
        while (used.has(slug) || reserved.has(slug)) slug += "-client";
        used.add(slug);
        return [c.id, slug];
      }),
  );
}
