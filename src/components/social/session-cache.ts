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
export async function socialFetch(
  owner: string,
  url: string,
  options?: RequestInit,
) {
  const key = socialRequestKey(url, options);
  const cached = readSocialCache(owner, key);
  if (cached !== undefined) return Response.json(cached);
  const generation = generations.get(owner) ?? 0;
  const response = await fetch(url, options);
  if (response.ok && !options?.signal?.aborted) {
    const data = await response.clone().json();
    if (
      !options?.signal?.aborted &&
      generation === (generations.get(owner) ?? 0)
    )
      writeSocialCache(owner, key, data);
  } else if (response.status === 401 || response.status === 403)
    clearSocialCache(owner);
  return response;
}
export function useSocialCacheScope() {
  return useContext(SocialCacheScope);
}
