import type { PoolClient } from 'pg';
import * as repo from '../repositories/notification.repo.js';

export async function enqueueNotificationInTx(
  client: PoolClient,
  tenantId: string,
  userId: string,
  title: string,
  body: string,
  channel: 'IN_APP' | 'WEBHOOK_SIM' = 'IN_APP'
) {
  return repo.insertNotification(client, { tenantId, userId, channel, title, body });
}

export async function dispatchNotificationsInTx(
  client: PoolClient,
  simulateFailure = false
): Promise<{ delivered: number; retried: number; deadLettered: number }> {
  const rows = await repo.claimRetryableNotifications(client, 25);
  let delivered = 0;
  let retried = 0;
  let deadLettered = 0;

  for (const row of rows) {
    if (simulateFailure || row.channel === 'WEBHOOK_SIM') {
      const nextAttempts = row.attempts + 1;
      await repo.markNotificationFailed(client, row.id, nextAttempts, 'Simulated transport error');
      if (nextAttempts >= 3) deadLettered += 1;
      else retried += 1;
    } else {
      await repo.markNotificationDelivered(client, row.id);
      delivered += 1;
    }
  }
  return { delivered, retried, deadLettered };
}
