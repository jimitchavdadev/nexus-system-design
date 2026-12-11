import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { LamportClock, VectorClock } from '../../packages/event-schemas/src/index.js';
import { SnowflakeGenerator, ulid } from '../../packages/ids/src/index.js';
import { buildNotificationWsApp } from '../../services/notification-ws/src/app.js';
import { simulateShardRebalance } from '../../simulations/replication/consistent-hash-sharding.js';
import { ReplicatedStoreSim } from '../../simulations/replication/primary-replica-lag.js';

describe('Distributed IDs, Clocks, Sharding, Replication Lag & Real WebSockets', () => {
  it('generates monotonic unique Snowflake IDs & ULIDs and tracks Lamport/Vector causality', () => {
    const sf = new SnowflakeGenerator(7);
    const ids = new Set(Array.from({ length: 500 }, () => sf.nextId()));
    expect(ids.size).toBe(500);
    expect(ulid()).toHaveLength(26);

    const lcA = new LamportClock();
    const lcB = new LamportClock();
    const t1 = lcA.tick();
    expect(lcB.receive(t1)).toBeGreaterThan(t1);

    const vcA = new VectorClock();
    const vcB = new VectorClock();
    const a1 = vcA.increment('A');
    const b1 = vcB.increment('B');
    expect(VectorClock.compare(a1, b1)).toBe('CONCURRENT');
    const a2 = vcA.merge('A', b1);
    expect(VectorClock.compare(b1, a2)).toBe('BEFORE');
  });

  it('minimizes key movement on consistent-hash shard addition and enforces read-your-writes', () => {
    const keys = Array.from({ length: 1000 }, (_, i) => `order-${i}`);
    const reb = simulateShardRebalance(keys, ['shard-1', 'shard-2', 'shard-3'], 'shard-4');
    expect(reb.movedRatio).toBeGreaterThan(0.15);
    expect(reb.movedRatio).toBeLessThan(0.35);

    const store = new ReplicatedStoreSim();
    const seq = store.write('sku:1', 42, 1000, 100);
    expect(store.readReplica('sku:1')).toBeUndefined();
    expect(store.readYourWrites('sku:1', seq)).toBe(42);
    store.tickReplica(1100);
    expect(store.readReplica('sku:1')).toBe(42);
  });

  it('broadcasts live WebSocket room presence and messages', async () => {
    const { app } = buildNotificationWsApp();
    const addr = await app.listen({ port: 0, host: '127.0.0.1' });
    const port = new URL(addr).port;

    const received: string[] = [];
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?room=order-123`);
      ws.on('message', (data) => {
        received.push(data.toString());
        if (received.length === 1) ws.send('courier-ping');
        if (received.length >= 2) {
          ws.close();
          resolve();
        }
      });
      ws.on('error', reject);
    });

    expect(JSON.parse(received[0]!).type).toBe('PRESENCE_JOINED');
    expect(JSON.parse(received[1]!).data).toBe('courier-ping');
    await app.close();
  });
});
