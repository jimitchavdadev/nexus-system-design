interface Entry<V> {
  value: V;
  expiresAt: number;
  freq: number;
}

export type EvictionPolicy = 'LRU' | 'LFU' | 'FIFO';

export class MemoryCache<V> {
  private map = new Map<string, Entry<V>>();
  public hits = 0;
  public misses = 0;

  constructor(
    private readonly capacity: number,
    private readonly policy: EvictionPolicy = 'LRU'
  ) {}

  get(key: string): V | undefined {
    const entry = this.map.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (entry.expiresAt <= Date.now()) {
      this.map.delete(key);
      this.misses += 1;
      return undefined;
    }
    this.hits += 1;
    entry.freq += 1;
    if (this.policy === 'LRU') {
      this.map.delete(key);
      this.map.set(key, entry);
    }
    return entry.value;
  }

  set(key: string, value: V, ttlMs = 60_000): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.capacity) {
      this.evictOne();
    }
    this.map.set(key, { value, expiresAt: Date.now() + ttlMs, freq: 1 });
  }

  delete(key: string): void {
    this.map.delete(key);
  }

  size(): number {
    return this.map.size;
  }

  private evictOne(): void {
    if (this.policy === 'LFU') {
      let minKey: string | undefined;
      let minFreq = Infinity;
      for (const [k, v] of this.map) {
        if (v.freq < minFreq) {
          minFreq = v.freq;
          minKey = k;
        }
      }
      if (minKey !== undefined) this.map.delete(minKey);
      return;
    }
    const oldest = this.map.keys().next().value;
    if (oldest !== undefined) this.map.delete(oldest);
  }
}
