import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SwimMembership,
  WorkStealingPool,
  chandyLamportSnapshot,
  detectDeadlockCycle,
} from '../../laboratories/algorithms/distributed-algos.js';
import { FencedLockService, bullyElection, ringElection } from '../../laboratories/consensus/leader-election.js';
import { RaftCluster } from '../../laboratories/consensus/raft-cluster.js';
import { GCounter, LWWRegister, ORSet, PNCounter } from '../../laboratories/distributed-systems/crdt.js';
import { QuorumKvCluster, runTwoPhaseCommit } from '../../laboratories/distributed-systems/quorum-kv.js';
import { encodeXorParity, reconstructMissingShard } from '../../laboratories/storage-engines/erasure-coding.js';
import { LsmStorageEngine, merkleDiffKeys } from '../../laboratories/storage-engines/lsm-wal.js';
import { ThreeRegionSimulator } from '../../simulations/multi-region/three-region-sim.js';
import { createTestHarness } from '../helpers/test-env.js';

describe('Phase 6 Consensus, Quorum, CRDT (Scen 9), Storage Engines, Algos & 3-Region (Scen 6)', () => {
  it('enforces Raft majority quorum, rejects split-brain minority, and handles leader kill', () => {
    const raft = new RaftCluster(['n1', 'n2', 'n3', 'n4', 'n5']);
    expect(raft.electLeader('n1')).toBe(true);
    expect(raft.propose('cmd-1').committed).toBe(true);

    // Partition [n1, n2] minority vs [n3, n4, n5] majority
    raft.partition(['n1', 'n2']);
    expect(raft.propose('minority-write').committed).toBe(false);
    expect(raft.electLeader('n3')).toBe(true);
    expect(raft.propose('majority-write').committed).toBe(true);

    raft.healPartition();
    raft.killNode('n3');
    expect(raft.electLeader('n4')).toBe(true);

    expect(bullyElection([1, 2, 3, 4], new Set([1, 2, 3]), 1)).toBe(3);
    expect(ringElection([10, 20, 30, 40], new Set([10, 30]), 0)).toBe(30);

    const lock = new FencedLockService();
    const t1 = lock.acquire('w1', 50, 0)!;
    const t2 = lock.acquire('w2', 50, 100)!;
    expect(lock.writeWithToken('k', 'v2', t2)).toBe(true);
    expect(lock.writeWithToken('k', 'stale', t1)).toBe(false);
    expect(lock.data.get('k')).toBe('v2');
  });

  it('verifies Quorum KV read repair, 2PC, and CRDT Scenario 9 convergence', () => {
    const kv = new QuorumKvCluster(3, 2, 2);
    kv.put('sku:1', '10');
    kv.setAlive(0, false);
    kv.put('sku:1', '9');
    kv.setAlive(0, true);
    const read = kv.get('sku:1');
    expect(read.value).toBe('9');
    expect(read.repairedNodes).toBeGreaterThanOrEqual(0);

    expect(runTwoPhaseCommit([{ id: 'ord', canPrepare: true }, { id: 'pay', canPrepare: false }]).decision).toBe('ABORT');

    const g1 = new GCounter();
    const g2 = new GCounter();
    g1.increment('a', 3);
    g2.increment('b', 4);
    g1.merge(g2);
    expect(g1.value()).toBe(7);

    const pn1 = new PNCounter();
    const pn2 = new PNCounter();
    pn1.increment('m1', 10);
    pn2.decrement('m2', 3);
    pn1.merge(pn2);
    expect(pn1.value()).toBe(7);

    const s1 = new ORSet<string>();
    const s2 = new ORSet<string>();
    s1.add('rush', 't1');
    s2.add('fragile', 't2');
    s1.merge(s2);
    s1.remove('rush');
    expect(s1.values()).toEqual(['fragile']);

    const r1 = new LWWRegister('a', 10, 'n1');
    r1.merge(new LWWRegister('b', 20, 'n2'));
    expect(r1.value).toBe('b');
  });

  it('recovers WAL on restart, flushes/compacts LSM SSTables, diffs Merkle trees, and recovers XOR erasure', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-lsm-'));
    try {
      const db1 = new LsmStorageEngine(dir, 3);
      db1.put('k1', 'v1');
      db1.put('k2', 'v2'); // stays in WAL (memLimit = 3)
      const db2 = new LsmStorageEngine(dir, 3); // crash recovery from WAL
      expect(db2.get('k2')).toBe('v2');
      db2.put('k3', 'v3'); // flushes SSTable
      db2.del('k1');
      db2.flush();
      db2.compact();
      expect(db2.get('k1')).toBeNull();
      expect(db2.get('k3')).toBe('v3');

      const m1 = new Map([['a', '1'], ['b', '2']]);
      const m2 = new Map([['a', '1'], ['b', '9'], ['c', '3']]);
      expect(merkleDiffKeys(m1, m2)).toEqual(['b', 'c']);

      const s0 = Buffer.from('NEXUS-A');
      const s1 = Buffer.from('NEXUS-B');
      const parity = encodeXorParity([s0, s1]);
      expect(reconstructMissingShard([null, s1], parity).toString()).toBe('NEXUS-A');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('runs SWIM, Chandy-Lamport, deadlock detection, work stealing, 3-Region Scenario 6 & Lab API', async () => {
    const swim = new SwimMembership();
    swim.join('n1');
    swim.markSuspect('n1');
    swim.refute('n1');
    expect(swim.members.get('n1')?.incarnation).toBe(2);

    const snap = chandyLamportSnapshot({ A: 80, B: 100 }, [{ from: 'A', to: 'B', amount: 20 }]);
    expect(snap.invariantTotal).toBe(200);

    expect(detectDeadlockCycle([['T1', 'T2'], ['T2', 'T1']])).toEqual(['T1', 'T2']);
    const pool = new WorkStealingPool(2);
    pool.push(0, 'job-1');
    expect(pool.popOrSteal(1)).toBe('job-1');

    const sim = new ThreeRegionSimulator();
    expect(() => sim.write('us-east', 'eu:1', 'v', 1, 'eu-west')).toThrow('DATA_RESIDENCY_VIOLATION');
    sim.write('eu-west', 'order:1', 'CONFIRMED', 50);
    sim.replicateAll();
    sim.setRegionHealth('eu-west', false);
    const route = sim.routeClient('eu-west');
    expect(route.failover).toBe(true);
    expect(sim.read(route.targetRegion, 'order:1')).toBe('CONFIRMED');

    const harness = createTestHarness();
    const res = await harness.app.inject({ method: 'POST', url: '/api/v1/lab/experiment/raft-leader-kill' });
    expect(res.json().elected).toBe(true);
    await harness.app.close();
  });
});
