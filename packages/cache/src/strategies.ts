import { MemoryCache } from './memory-cache.js';

export class SingleflightGroup {
  private inflight = new Map<string, Promise<unknown>>();

  async do<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.inflight.get(key);
    if (existing) return existing as Promise<T>;
    const promise = fn().finally(() => {
      this.inflight.delete(key);
    });
    this.inflight.set(key, promise);
    return promise;
  }
}

export async function cacheAside<T>(
  cache: MemoryCache<T>,
  sf: SingleflightGroup,
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  return sf.do(key, async () => {
    const secondCheck = cache.get(key);
    if (secondCheck !== undefined) return secondCheck;
    const val = await loader();
    cache.set(key, val, ttlMs);
    return val;
  });
}
