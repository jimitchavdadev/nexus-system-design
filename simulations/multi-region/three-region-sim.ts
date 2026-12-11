import { LWWRegister } from '@nexus/labs/crdt';

export type RegionId = 'us-east' | 'eu-west' | 'ap-south';

const RTT_MS: Record<RegionId, Record<RegionId, number>> = {
  'us-east': { 'us-east': 5, 'eu-west': 75, 'ap-south': 185 },
  'eu-west': { 'us-east': 75, 'eu-west': 5, 'ap-south': 130 },
  'ap-south': { 'us-east': 185, 'eu-west': 130, 'ap-south': 5 },
};

export class ThreeRegionSimulator {
  private regions = new Map<RegionId, { healthy: boolean; kv: Map<string, LWWRegister<string>> }>();

  constructor() {
    (['us-east', 'eu-west', 'ap-south'] as const).forEach((r) => {
      this.regions.set(r, { healthy: true, kv: new Map() });
    });
  }

  setRegionHealth(region: RegionId, healthy: boolean): void {
    this.regions.get(region)!.healthy = healthy;
  }

  routeClient(homeRegion: RegionId): { targetRegion: RegionId; rttMs: number; failover: boolean } {
    if (this.regions.get(homeRegion)!.healthy) {
      return { targetRegion: homeRegion, rttMs: RTT_MS[homeRegion][homeRegion], failover: false };
    }
    const candidates = (['us-east', 'eu-west', 'ap-south'] as const)
      .filter((r) => this.regions.get(r)!.healthy)
      .sort((a, b) => RTT_MS[homeRegion][a] - RTT_MS[homeRegion][b]);
    if (candidates.length === 0) throw new Error('ALL_REGIONS_DOWN');
    const chosen = candidates[0]!;
    return { targetRegion: chosen, rttMs: RTT_MS[homeRegion][chosen], failover: true };
  }

  write(region: RegionId, key: string, value: string, ts: number, residencyPin?: RegionId): RegionId {
    if (residencyPin && residencyPin !== region) {
      throw new Error(`DATA_RESIDENCY_VIOLATION:${residencyPin}`);
    }
    const target = this.routeClient(region).targetRegion;
    const store = this.regions.get(target)!.kv;
    const reg = store.get(key) ?? new LWWRegister<string>('', 0, target);
    reg.set(value, ts, target);
    store.set(key, reg);
    return target;
  }

  replicateAll(): number {
    let syncedKeys = 0;
    const healthyRegions = (['us-east', 'eu-west', 'ap-south'] as const).filter(
      (r) => this.regions.get(r)!.healthy
    );
    for (const src of healthyRegions) {
      for (const [k, reg] of this.regions.get(src)!.kv) {
        for (const dst of healthyRegions) {
          if (src === dst) continue;
          const dstStore = this.regions.get(dst)!.kv;
          const cur = dstStore.get(k) ?? new LWWRegister<string>('', 0, dst);
          cur.merge(reg);
          dstStore.set(k, cur);
          syncedKeys += 1;
        }
      }
    }
    return syncedKeys;
  }

  read(region: RegionId, key: string): string | undefined {
    return this.regions.get(region)!.kv.get(key)?.value;
  }
}
