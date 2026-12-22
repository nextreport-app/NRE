"use client";
import { createContext, useContext } from "react";

/** Tab-memory only: never persist social data or credentials to browser storage. */
export const SocialCacheScope = createContext("");
const entries = new Map<string, unknown>();
const generations = new Map<string, number>();
export function readSocialCache<T>(owner: string, key: string): T | undefined {
  return owner
    ? (entries.get(JSON.stringify([owner, key])) as T | undefined)
    : undefined;
}
export function writeSocialCache(owner: string, key: string, value: unknown) {
  if (!owner) return;
  const scoped = JSON.stringify([owner, key]);
  entries.delete(scoped);
  entries.set(scoped, value);
  while (entries.size > 40) entries.delete(entries.keys().next().value!);
}
export function clearSocialCache(owner: string, dataOnly = false) {
  generations.set(owner, (generations.get(owner) ?? 0) + 1);
  for (const key of entries.keys())
    if (
      JSON.parse(key)[0] === owner &&
      (!dataOnly ||
        (JSON.parse(key)[1] !== "view" &&
          JSON.parse(JSON.parse(key)[1])[0] !== "/api/social/properties"))
    )
      entries.delete(key);
}
export function socialRequestKey(url: string, options?: RequestInit) {
  const body = options?.body ? JSON.parse(String(options.body)) : undefined;
  if (body) delete body.force;
  return JSON.stringify([url, body]);
}
const requests = new Map<string, Promise<Response>>();
const readVersions = new Map<string, number>();
export async function socialFetch(
  owner: string,
  url: string,
  options?: RequestInit,
) {
  const key = socialRequestKey(url, options),
    force = !!options?.body && JSON.parse(String(options.body)).force === true,
    scope = JSON.stringify([owner, key]),
    cached = force ? undefined : readSocialCache(owner, key);
  if (cached !== undefined) return Response.json(cached);
  const generation = generations.get(owner) ?? 0,
    requestKey = JSON.stringify([owner, generation, key, !!force]);
  let request =
    requests.get(JSON.stringify([owner, generation, key, true])) ??
    requests.get(requestKey);
  if (!request) {
    if (force) entries.delete(scope);
    const version = (readVersions.get(scope) ?? 0) + 1;
    readVersions.set(scope, version);
    if (readVersions.size > 200)
      readVersions.delete(readVersions.keys().next().value!);
    const sharedOptions = { ...options, signal: AbortSignal.timeout(45000) };
    request = (async () => {
      let response: Response;
      try { response = await fetch(url, sharedOptions); }
      catch(error) { if (sharedOptions.signal.aborted) throw new Error("Social data took too long to respond. Please retry."); throw error; }
      if (
        response.ok &&
        generation === (generations.get(owner) ?? 0) &&
        readVersions.get(scope) === version
      )
        writeSocialCache(owner, key, await response.clone().json());
      else if (response.status === 401 || response.status === 403)
        clearSocialCache(owner);
      return response;
    })();
    requests.set(requestKey, request);
    request
      .finally(() => {
        if (requests.get(requestKey) === request) requests.delete(requestKey);
      })
      .catch(() => {});
  }
  return (await request).clone();
}
export function useSocialCacheScope() {
  return useContext(SocialCacheScope);
}

/** Prepare connected Pages and both platforms, with bounded provider concurrency. */
export async function warmSocialPerformance(
  owner: string,
  period: import("@/lib/performance-navigation").PerformancePeriod,
) {
  const response = await socialFetch(owner, "/api/social/properties", {
    cache: "no-store",
  });
  if (!response.ok) return;
  const data = await response.json();
  const pages: { id: string; hasInstagram?: boolean }[] = (
    data.connections ?? []
  ).flatMap(
    (c: { properties?: { id: string; hasInstagram?: boolean }[] }) =>
      c.properties ?? [],
  );
  const { forEachConcurrent } = await import("@/lib/for-each-concurrent");
  await forEachConcurrent(pages.slice(0,1), 1, async (page) => {
    for (const platform of page.hasInstagram
      ? ["facebook", "instagram"]
      : ["facebook"]) {
      const query = {
        platform,
        ...(period.days === "custom"
          ? { days: 30, start: period.start, end: period.end }
          : { days: period.days }),
      };
      const post = (endpoint: string, body: unknown) =>
        socialFetch(
          owner,
          `/api/social/properties/${encodeURIComponent(page.id)}/${endpoint}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
        );
      await Promise.allSettled([
        post("insights", { ...query, force: false }),
        post("content", { ...query, stories: false, force: false }),
      ]);
    }
  });
}
