/** Bound both the connection and response body without retrying a write automatically. */
export function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = 45_000) {
  const deadline = AbortSignal.timeout(timeoutMs);
  return fetch(input, {
    ...init,
    signal: init.signal ? AbortSignal.any([init.signal, deadline]) : deadline,
  });
}

export function requestErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.name === "TimeoutError")
    return "This is taking longer than expected. Please try again.";
  if (error instanceof TypeError) return fallback;
  return error instanceof Error ? error.message : fallback;
}
