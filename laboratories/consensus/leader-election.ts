export function bullyElection(nodeIds: number[], aliveSet: Set<number>, initiator: number): number {
  const candidates = nodeIds.filter((id) => aliveSet.has(id) && id >= initiator);
  if (candidates.length === 0) throw new Error('NO_ALIVE_NODES');
  return Math.max(...candidates);
}

export function ringElection(ringIds: number[], aliveSet: Set<number>, startIdx: number): number {
  const active: number[] = [];
  for (let i = 0; i < ringIds.length; i += 1) {
    const id = ringIds[(startIdx + i) % ringIds.length]!;
    if (aliveSet.has(id)) active.push(id);
  }
  if (active.length === 0) throw new Error('NO_ALIVE_NODES');
  return Math.max(...active);
}

export class FencedLockService {
  private fencingSeq = 0;
  private lock: { owner: string; token: number; expiresAt: number } | null = null;
  private maxObservedToken = 0;
  public data = new Map<string, string>();

  acquire(owner: string, ttlMs = 1000, now = Date.now()): number | null {
    if (this.lock && this.lock.expiresAt > now && this.lock.owner !== owner) {
      return null;
    }
    this.fencingSeq += 1;
    this.lock = { owner, token: this.fencingSeq, expiresAt: now + ttlMs };
    return this.fencingSeq;
  }

  writeWithToken(key: string, value: string, token: number): boolean {
    if (token < this.maxObservedToken) return false;
    this.maxObservedToken = token;
    this.data.set(key, value);
    return true;
  }
}
