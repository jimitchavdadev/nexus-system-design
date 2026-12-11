export interface EdgePop {
  id: string;
  region: string;
  healthy: boolean;
  cache: Map<string, { body: string; etag: string; expiresAt: number }>;
}

export class LocalCdnSimulator {
  private origin = new Map<string, { body: string; etag: string; ttlMs: number }>();
  private pops: EdgePop[];
  public originFetches = 0;
  public edgeHits = 0;

  constructor(regions = ['us-east', 'eu-west', 'ap-south']) {
    this.pops = regions.map((r) => ({ id: `pop-${r}`, region: r, healthy: true, cache: new Map() }));
  }

  putOrigin(path: string, body: string, ttlMs = 30_000): void {
    this.origin.set(path, { body, etag: `W/"${body.length}-${Date.now()}"`, ttlMs });
  }

  setPopHealth(region: string, healthy: boolean): void {
    const pop = this.pops.find((p) => p.region === region);
    if (pop) pop.healthy = healthy;
  }

  fetch(region: string, path: string, now = Date.now()): { servedBy: string; cacheStatus: 'HIT' | 'MISS'; body: string } {
    const pop = this.pops.find((p) => p.region === region && p.healthy) ?? this.pops.find((p) => p.healthy);
    if (!pop) throw new Error('ALL_POPS_DOWN');

    const cached = pop.cache.get(path);
    if (cached && cached.expiresAt > now) {
      this.edgeHits += 1;
      return { servedBy: pop.id, cacheStatus: 'HIT', body: cached.body };
    }

    const orig = this.origin.get(path);
    if (!orig) throw new Error('ORIGIN_404');
    this.originFetches += 1;
    pop.cache.set(path, { body: orig.body, etag: orig.etag, expiresAt: now + orig.ttlMs });
    return { servedBy: pop.id, cacheStatus: 'MISS', body: orig.body };
  }

  purge(path: string): void {
    for (const pop of this.pops) pop.cache.delete(path);
  }
}
