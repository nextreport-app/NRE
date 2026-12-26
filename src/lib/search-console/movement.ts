import type { GscSnapshot } from "./model";
type SearchRows = GscSnapshot["pages"];
export function searchMovement(current: SearchRows, previous: SearchRows) {
  const before = new Map(previous.map((row) => [row.name, row]));
  const after = new Map(current.map((row) => [row.name, row]));
  return Array.from(new Set([...after.keys(), ...before.keys()]), (name) => {
    const a = after.get(name);
    const b = before.get(name);
    const change = a && b ? a.clicks - b.clicks : null;
    return {
      name,
      current: a,
      previous: b,
      change,
      group:
        change === null
          ? "unmatched"
          : change === 0
            ? "flat"
            : change > 0
              ? "gained"
              : "lost",
      lowVolume: !!a && !!b && Math.min(a.impressions, b.impressions) < 20,
    };
  }).sort(
    (a, b) =>
      Math.abs(b.change ?? 0) - Math.abs(a.change ?? 0) ||
      a.name.localeCompare(b.name),
  );
}
