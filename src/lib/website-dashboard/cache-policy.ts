export const WEBSITE_REFRESH_COOLDOWN_MS = 5 * 60_000;

/** Only skip an automatic read that the service would return from cache. */
export function skipOpeningRefresh(
  snapshot: { data: unknown; fresh: boolean; refreshing: boolean; retryAfter: number } | undefined,
  now: number,
) {
  if (snapshot?.refreshing) return true; // The active lease is polled separately.
  return !!snapshot?.data && snapshot.fresh && now < snapshot.retryAfter;
}
