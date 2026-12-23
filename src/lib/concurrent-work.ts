function concurrencyLimit(value: number): number {
  if (!Number.isFinite(value) || value < 1) throw new RangeError("Concurrency must be positive.");
  return Math.floor(value);
}

/** Keep slots occupied without a batch barrier. Stop on failure and drain active work before rejecting. */
export async function mapConcurrent<T, R>(items: readonly T[], limit: number, worker: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const size = concurrencyLimit(limit), results = new Array<R>(items.length);
  let next = 0, failed = false, failure: unknown;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (!failed) {
      const index = next++;
      if (index >= items.length) return;
      try { results[index] = await worker(items[index], index); }
      catch (error) { if (!failed) { failed = true; failure = error; } }
    }
  }));
  if (failed) throw failure;
  return results;
}

/** Preserve each task's result type and position while applying the same request limit. */
export function runConcurrent<const T extends readonly (() => Promise<unknown>)[]>(limit: number, tasks: T): Promise<{ [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  return mapConcurrent(tasks, limit, task => task()) as Promise<{ [K in keyof T]: Awaited<ReturnType<T[K]>> }>;
}
