import { createHash } from 'node:crypto';

function hash32(key: string): number {
  const buf = createHash('sha256').update(key).digest();
  return buf.readUInt32BE(0);
}

export class ConsistentHashShardRing {
  private ring: Array<{ pos: number; shardId: string }> = [];

  constructor(private readonly vnodes = 64) {}

  addShard(shardId: string): void {
    for (let i = 0; i < this.vnodes; i += 1) {
      this.ring.push({ pos: hash32(`${shardId}#${i}`), shardId });
    }
    this.ring.sort((a, b) => a.pos - b.pos);
  }

  removeShard(shardId: string): void {
    this.ring = this.ring.filter((n) => n.shardId !== shardId);
  }

  route(key: string): string {
    if (this.ring.length === 0) throw new Error('NO_SHARDS');
    const h = hash32(key);
    let lo = 0;
    let hi = this.ring.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.ring[mid]!.pos >= h) hi = mid;
      else lo = mid + 1;
    }
    return this.ring[lo]!.pos >= h ? this.ring[lo]!.shardId : this.ring[0]!.shardId;
  }
}

export function simulateShardRebalance(keys: string[], initialShards: string[], addedShard: string) {
  const ring = new ConsistentHashShardRing(64);
  for (const s of initialShards) ring.addShard(s);
  const before = new Map(keys.map((k) => [k, ring.route(k)]));
  ring.addShard(addedShard);
  let moved = 0;
  for (const k of keys) {
    if (ring.route(k) !== before.get(k)) moved += 1;
  }
  return { totalKeys: keys.length, movedKeys: moved, movedRatio: Number((moved / keys.length).toFixed(3)) };
}
