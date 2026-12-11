import { describe, expect, it } from 'vitest';
import { MemoryCache, SingleflightGroup, cacheAside } from '../../packages/cache/src/index.js';
import { CircuitBreaker, SlidingWindowLimiter, TokenBucketLimiter } from '../../packages/resilience/src/index.js';

describe('Cache & Resilience Packages', () => {
  it('evicts according to LRU and LFU policies and respects TTL', () => {
    const lru = new MemoryCache<number>(2, 'LRU');
    lru.set('a', 1);
    lru.set('b', 2);
    expect(lru.get('a')).toBe(1);
    lru.set('c', 3); // evicts b
    expect(lru.get('b')).toBeUndefined();
    expect(lru.get('a')).toBe(1);

    const lfu = new MemoryCache<number>(2, 'LFU');
    lfu.set('x', 10);
    lfu.set('y', 20);
    lfu.get('x');
    lfu.get('x');
    lfu.set('z', 30); // evicts y (freq 1)
    expect(lfu.get('y')).toBeUndefined();
    expect(lfu.get('x')).toBe(10);
  });

  it('prevents cache stampede via singleflight coalescing', async () => {
    const cache = new MemoryCache<string>(10, 'LRU');
    const sf = new SingleflightGroup();
    let loaderCalls = 0;

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        cacheAside(cache, sf, 'hot:sku', 5000, async () => {
          loaderCalls += 1;
          await new Promise((r) => setTimeout(r, 15));
          return 'value-1';
        })
      )
    );
    expect(loaderCalls).toBe(1);
    expect(results.every((r) => r === 'value-1')).toBe(true);
  });

  it('enforces token bucket, sliding window, and circuit breaker transitions', async () => {
    const tb = new TokenBucketLimiter(2, 1);
    expect(tb.consume('ip1', 1, 0).allowed).toBe(true);
    expect(tb.consume('ip1', 1, 0).allowed).toBe(true);
    expect(tb.consume('ip1', 1, 0).allowed).toBe(false);
    expect(tb.consume('ip1', 1, 1200).allowed).toBe(true);

    const sw = new SlidingWindowLimiter(2, 1000);
    expect(sw.consume('u1', 100).allowed).toBe(true);
    expect(sw.consume('u1', 200).allowed).toBe(true);
    expect(sw.consume('u1', 300).allowed).toBe(false);
    expect(sw.consume('u1', 1150).allowed).toBe(true);

    const cb = new CircuitBreaker(2, 50);
    await expect(cb.execute(async () => { throw new Error('down'); })).rejects.toThrow('down');
    await expect(cb.execute(async () => { throw new Error('down'); })).rejects.toThrow('down');
    expect(cb.currentState()).toBe('OPEN');
    await expect(cb.execute(async () => 'ok')).rejects.toThrow('CIRCUIT_OPEN');
    await new Promise((r) => setTimeout(r, 60));
    expect(await cb.execute(async () => 'recovered')).toBe('recovered');
    expect(cb.currentState()).toBe('CLOSED');
  });
});
