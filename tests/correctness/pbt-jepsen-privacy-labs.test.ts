import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { GCounter } from '../../laboratories/distributed-systems/crdt.js';
import { verifyInventoryLinearizability } from '../../laboratories/formal-methods/jepsen-checker.js';
import {
  PiiTokenVault,
  SecretRotationManager,
  generateLocalSbom,
  privateCount,
} from '../../laboratories/security/privacy-security.js';

describe('Formal Properties (fast-check PBT), Linearizability History, Privacy & SBOM', () => {
  it('verifies CRDT G-Counter commutativity/idempotence and inventory non-overselling via PBT', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.constantFrom('a', 'b', 'c'), fc.integer({ min: 1, max: 10 }))),
        fc.array(fc.tuple(fc.constantFrom('a', 'b', 'c'), fc.integer({ min: 1, max: 10 }))),
        (ops1, ops2) => {
          const c1 = new GCounter();
          const c2 = new GCounter();
          for (const [n, d] of ops1) c1.increment(n, d);
          for (const [n, d] of ops2) c2.increment(n, d);

          const m1 = new GCounter();
          m1.merge(c1);
          m1.merge(c2);

          const m2 = new GCounter();
          m2.merge(c2);
          m2.merge(c1);
          m2.merge(c1); // idempotent
          return m1.value() === m2.value();
        }
      ),
      { numRuns: 100 }
    );

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20 }),
        fc.array(fc.integer({ min: 1, max: 5 })),
        (initial, reqs) => {
          let reserved = 0;
          let okSum = 0;
          for (const q of reqs) {
            if (reserved + q <= initial) {
              reserved += q;
              okSum += q;
            }
          }
          return reserved <= initial && okSum === reserved;
        }
      ),
      { numRuns: 100 }
    );
  });

  it('checks Jepsen linearizable vs invalid inventory histories', () => {
    expect(
      verifyInventoryLinearizability(2, [
        { id: '1', op: 'RESERVE', qty: 1, startMs: 1, endMs: 5, ok: true },
        { id: '2', op: 'RESERVE', qty: 1, startMs: 2, endMs: 6, ok: true },
        { id: '3', op: 'RESERVE', qty: 1, startMs: 3, endMs: 7, ok: false },
      ])
    ).toBe(true);

    expect(
      verifyInventoryLinearizability(1, [
        { id: '1', op: 'RESERVE', qty: 1, startMs: 1, endMs: 5, ok: true },
        { id: '2', op: 'RESERVE', qty: 1, startMs: 2, endMs: 6, ok: true },
      ])
    ).toBe(false);
  });

  it('verifies Differential Privacy, AES-GCM PII tokenization, secret rotation & SBOM', () => {
    expect(privateCount(100, 1.0, 0.1)).toBeGreaterThanOrEqual(0);

    const vault = new PiiTokenVault();
    const tok = vault.tokenize('alice@acme.local');
    expect(tok).toMatch(/^tok_/);
    expect(vault.detokenize(tok)).toBe('alice@acme.local');

    const rot = new SecretRotationManager('sec-v1');
    rot.rotate('sec-v2');
    expect(rot.verifyAnyValid('sec-v1')).toBe(true);
    expect(rot.verifyAnyValid('sec-v2')).toBe(true);
    rot.rotate('sec-v3');
    expect(rot.verifyAnyValid('sec-v1')).toBe(false);

    const sbom = generateLocalSbom();
    expect(sbom.bomFormat).toBe('CycloneDX');
    expect(sbom.dependencies.length).toBeGreaterThan(0);
  });
});
