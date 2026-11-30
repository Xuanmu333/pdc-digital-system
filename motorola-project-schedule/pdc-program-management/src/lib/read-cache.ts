/** Coalesce simultaneous reads and keep successful results briefly. */
export function createReadCache<T>(ttlMs: number, read: () => Promise<T>, errorBackoffMs = 0) {
  let cached: { value: T; at: number } | null = null;
  let failed: { error: unknown; until: number } | null = null;
  let failures = 0;
  let pending: Promise<T> | null = null;
  let generation = 0;

  return {
    get(): Promise<T> {
      if (cached && Date.now() - cached.at < ttlMs) return Promise.resolve(cached.value);
      if (failed && Date.now() < failed.until) return Promise.reject(failed.error);
      if (pending) return pending;
      const currentGeneration = generation;
      const request = read().then(
        (value) => {
          if (generation === currentGeneration) {
            cached = { value, at: Date.now() };
            failed = null;
            failures = 0;
          }
          return value;
        },
        (error) => {
          if (generation === currentGeneration && errorBackoffMs > 0) {
            failures += 1;
            failed = { error, until: Date.now() + Math.min(errorBackoffMs * 2 ** (failures - 1), 30_000) };
          }
          throw error;
        },
      );
      pending = request;
      void request.then(
        () => { if (pending === request) pending = null; },
        () => { if (pending === request) pending = null; },
      );
      return request;
    },
    invalidate(): void {
      generation += 1;
      cached = null;
      failed = null;
      failures = 0;
      pending = null;
    },
  };
}
