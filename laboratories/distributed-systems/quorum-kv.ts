interface VersionedValue {
  value: string;
  version: number;
}

export class QuorumKvCluster {
  private nodes: Array<{ id: string; alive: boolean; store: Map<string, VersionedValue> }>;

  constructor(
    public readonly N = 3,
    public readonly R = 2,
    public readonly W = 2
  ) {
    this.nodes = Array.from({ length: N }, (_, i) => ({
      id: `kv-${i + 1}`, alive: true, store: new Map(),
    }));
  }

  setAlive(nodeIdx: number, alive: boolean): void {
    if (this.nodes[nodeIdx]) this.nodes[nodeIdx]!.alive = alive;
  }

  put(key: string, value: string): { version: number; acks: number } {
    const live = this.nodes.filter((n) => n.alive);
    if (live.length < this.W) throw new Error('QUORUM_WRITE_UNAVAILABLE');
    const maxVer = Math.max(0, ...live.map((n) => n.store.get(key)?.version ?? 0));
    const nextVer = maxVer + 1;
    const targets = live.slice(0, this.W);
    for (const n of targets) n.store.set(key, { value, version: nextVer });
    return { version: nextVer, acks: targets.length };
  }

  get(key: string): { value: string | null; version: number; repairedNodes: number } {
    const live = this.nodes.filter((n) => n.alive);
    if (live.length < this.R) throw new Error('QUORUM_READ_UNAVAILABLE');
    const respondents = live.slice(0, this.R);
    let newest: VersionedValue | null = null;
    for (const r of respondents) {
      const v = r.store.get(key);
      if (v && (!newest || v.version > newest.version)) newest = v;
    }
    let repairedNodes = 0;
    if (newest) {
      for (const r of respondents) {
        const cur = r.store.get(key);
        if (!cur || cur.version < newest.version) {
          r.store.set(key, { ...newest });
          repairedNodes += 1;
        }
      }
    }
    return { value: newest?.value ?? null, version: newest?.version ?? 0, repairedNodes };
  }
}

export function runTwoPhaseCommit(
  participants: Array<{ id: string; canPrepare: boolean }>
): { decision: 'COMMIT' | 'ABORT'; prepared: string[] } {
  const prepared: string[] = [];
  for (const p of participants) {
    if (!p.canPrepare) return { decision: 'ABORT', prepared };
    prepared.push(p.id);
  }
  return { decision: 'COMMIT', prepared };
}
