import { appendFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FencedLockService } from '../../laboratories/consensus/leader-election.js';
import { PiiTokenVault } from '../../laboratories/security/privacy-security.js';
import { encodeXorParity, reconstructMissingShard } from '../../laboratories/storage-engines/erasure-coding.js';
import { LsmStorageEngine } from '../../laboratories/storage-engines/lsm-wal.js';
import { buildNotificationWsApp } from '../../services/notification-ws/src/app.js';
import { ConsistentHashShardRing } from '../../simulations/replication/consistent-hash-sharding.js';

describe('Phase 9 Edge Invariants, Corruption Detection, SSE & Network Offline Check', () => {
  it('detects WAL checksum corruption and multi-shard erasure failure', () => {
    const dir = mkdtempSync(join(tmpdir(), 'nexus-corrupt-'));
    try {
      const db = new LsmStorageEngine(dir, 5);
      db.put('k1', 'v1');
      appendFileSync(join(dir, 'wal.log'), 'deadbeef|{"op":"PUT","key":"k2","val":"tampered"}\n');
      expect(() => new LsmStorageEngine(dir, 5)).toThrow('WAL_CHECKSUM_CORRUPTION');

      const parity = encodeXorParity([Buffer.from('AA'), Buffer.from('BB')]);
      expect(() => reconstructMissingShard([null, null], parity)).toThrow('MORE_THAN_ONE_SHARD_MISSING');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('verifies lock contention, shard removal, PII detokenization misses & SSE broadcast', async () => {
    const lock = new FencedLockService();
    expect(lock.acquire('w1', 5000, 10)).toBe(1);
    expect(lock.acquire('w2', 5000, 20)).toBeNull();

    const ring = new ConsistentHashShardRing(8);
    expect(() => ring.route('k')).toThrow('NO_SHARDS');
    ring.addShard('s1');
    ring.addShard('s2');
    ring.removeShard('s1');
    expect(ring.route('k')).toBe('s2');

    const vault = new PiiTokenVault();
    expect(vault.detokenize('tok_missing')).toBeNull();

    const { app } = buildNotificationWsApp();
    const res = await app.inject({
      method: 'POST',
      url: '/internal/broadcast',
      payload: { room: 'r1', tenantId: 't1', payload: { ok: true } },
    });
    expect(res.json()).toEqual({ wsSent: 0, sseSent: 0 });
    await app.close();
  });
});
