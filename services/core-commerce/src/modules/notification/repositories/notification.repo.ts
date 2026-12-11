import type { PoolClient } from 'pg';

export interface NotificationRow {
  id: string;
  user_id: string;
  channel: string;
  title: string;
  body: string;
  status: 'PENDING' | 'DELIVERED' | 'FAILED_RETRYING' | 'DEAD_LETTER';
  attempts: number;
  last_error: string | null;
  created_at: Date;
}

export async function insertNotification(
  client: PoolClient,
  input: {
    tenantId: string;
    userId: string;
    channel: 'IN_APP' | 'WEBHOOK_SIM';
    title: string;
    body: string;
    initialStatus?: 'PENDING' | 'FAILED_RETRYING';
  }
): Promise<NotificationRow> {
  const status = input.initialStatus ?? 'PENDING';
  const res = await client.query<NotificationRow>(
    `INSERT INTO notifications (tenant_id, user_id, channel, title, body, status)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [input.tenantId, input.userId, input.channel, input.title, input.body, status]
  );
  return res.rows[0]!;
}

export async function listUserNotifications(client: PoolClient, userId: string): Promise<NotificationRow[]> {
  const res = await client.query<NotificationRow>(
    'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
    [userId]
  );
  return res.rows;
}

export async function claimRetryableNotifications(client: PoolClient, limit = 20): Promise<NotificationRow[]> {
  const res = await client.query<NotificationRow>(
    `SELECT * FROM notifications
     WHERE status IN ('PENDING', 'FAILED_RETRYING') AND next_retry_at <= now()
     ORDER BY created_at ASC LIMIT $1 FOR UPDATE SKIP LOCKED`,
    [limit]
  );
  return res.rows;
}

export async function markNotificationDelivered(client: PoolClient, id: string): Promise<void> {
  await client.query(
    `UPDATE notifications SET status = 'DELIVERED', attempts = attempts + 1 WHERE id = $1`,
    [id]
  );
}

export async function markNotificationFailed(
  client: PoolClient,
  id: string,
  nextAttempts: number,
  error: string
): Promise<void> {
  const status = nextAttempts >= 3 ? 'DEAD_LETTER' : 'FAILED_RETRYING';
  const delaySec = Math.pow(2, nextAttempts) * 5;
  await client.query(
    `UPDATE notifications
     SET status = $2, attempts = $3, last_error = $4,
         next_retry_at = now() + ($5 || ' seconds')::interval
     WHERE id = $1`,
    [id, status, nextAttempts, error, String(delaySec)]
  );
}
