import { withTenantTx } from '@nexus/db';
import type { Pool, PoolClient } from 'pg';
import * as repo from '../repositories/outbox.repo.js';

export async function enqueueOutboxInTx(
  client: PoolClient,
  input: Parameters<typeof repo.insertOutboxEvent>[1]
) {
  return repo.insertOutboxEvent(client, input);
}

export async function relayOutboxBatch(
  pool: Pool,
  tenantId: string,
  publisher: (event: repo.OutboxRow) => Promise<void>
): Promise<{ publishedCount: number }> {
  return withTenantTx(pool, tenantId, async (client) => {
    const batch = await repo.claimUnpublishedOutbox(client, 25);
    const doneIds: string[] = [];
    for (const evt of batch) {
      await publisher(evt);
      doneIds.push(evt.id);
    }
    await repo.markOutboxPublished(client, doneIds);
    return { publishedCount: doneIds.length };
  });
}

export async function consumeWithInboxInTx(
  client: PoolClient,
  tenantId: string,
  consumerName: string,
  eventId: string,
  handler: () => Promise<void>
): Promise<{ processed: boolean; duplicate: boolean }> {
  const isNew = await repo.recordInboxEvent(client, consumerName, eventId, tenantId);
  if (!isNew) return { processed: false, duplicate: true };
  await handler();
  return { processed: true, duplicate: false };
}
