/** Memory for this browser tab only; every result and attempt is scoped to its signed-in owner. */
const entries = new Map<string, unknown>(),
  pending = new Map<string, Promise<unknown>>(),
  attempts = new Set<string>(),
  versions = new Map<string, number>();
/** Seed only the mounted owner's tab. Never replace an in-flight refresh. */
export function seedPerformanceSession(owner: string, url: string, value: unknown) {
  if (!owner) return;
  const key = JSON.stringify([owner, url]);
  if (pending.has(key)) return;
  entries.set(key, value);
  while (entries.size > 60) entries.delete(entries.keys().next().value!);
}

export async function readPerformanceSession<T>(
  owner: string,
  url: string,
  force = false,
): Promise<T> {
  const key = JSON.stringify([owner, url]);
  if (!force && owner && entries.has(key)) return entries.get(key) as T;
  if (!force && owner && pending.has(key))
    return pending.get(key) as Promise<T>;
  const version = (versions.get(key) ?? 0) + 1;
  versions.set(key, version);
  const request = (async () => {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(45000) });
    const data = await response.json();
    if (!response.ok) throw Error(data.error ?? "Performance could not load.");
    if (owner && versions.get(key) === version) {
      entries.set(key, data);
      while (entries.size > 60) entries.delete(entries.keys().next().value!);
    }
    return data as T;
  })();
  if (owner) pending.set(key, request);
  try {
    return await request;
  } finally {
    if (pending.get(key) === request) pending.delete(key);
  }
}
export function attemptPerformanceOnce(
  owner: string,
  key: string,
  run: () => Promise<unknown>,
) {
  const scoped = JSON.stringify([owner, key]);
  if (attempts.has(scoped)) return;
  attempts.add(scoped);
  while (attempts.size > 200) attempts.delete(attempts.values().next().value!);
  void run().catch(() => {});
}
export function clearPerformanceSession(owner: string) {
  for (const key of entries.keys())
    if (JSON.parse(key)[0] === owner) entries.delete(key);
  for (const key of versions.keys())
    if (JSON.parse(key)[0] === owner) {
      versions.set(key, (versions.get(key) ?? 0) + 1);
      pending.delete(key);
    }
  for (const key of attempts)
    if (JSON.parse(key)[0] === owner) attempts.delete(key);
}

export function firstPerformanceVisit(owner: string, key: string) {
  const scoped = JSON.stringify([owner, key]);
  if (attempts.has(scoped)) return false;
  attempts.add(scoped);
  return true;
}
export function forgetPerformanceVisit(owner: string, key: string) {
  attempts.delete(JSON.stringify([owner, key]));
}
export function peekPerformanceValue<T>(owner: string, key: string) {
  return owner
    ? (entries.get(JSON.stringify([owner, "value:" + key])) as T | undefined)
    : undefined;
}
export function storePerformanceValue(
  owner: string,
  key: string,
  value: unknown,
) {
  if (owner) {
    entries.set(JSON.stringify([owner, "value:" + key]), value);
    while (entries.size > 60) entries.delete(entries.keys().next().value!);
  }
}
export function deletePerformanceValue(owner: string, key: string) {
  entries.delete(JSON.stringify([owner, "value:" + key]));
}

export function peekPerformanceSession<T>(owner:string,url:string){return owner?entries.get(JSON.stringify([owner,url])) as T|undefined:undefined;}
