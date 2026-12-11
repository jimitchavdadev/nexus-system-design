import type { PoolClient } from 'pg';

export interface OutboxRow {
  id: string;
  tenant_id: string;
  aggregate_type: string;
  aggregate_id: string;
  event_type: string;
  schema_version: number;
  lamport_ts: number;
  correlation_id: string;
  payload: Record<string, unknown>;
  published_at: Date | null;
}

export async function insertOutboxEvent(
  client: PoolClient,
  input: {
    tenantId: string;
    aggregateType: string;
    aggregateId: string;
    eventType: string;
    schemaVersion?: number;
    lamportTs?: number;
    correlationId: string;
    payload: Record<string, unknown>;
  }
): Promise<OutboxRow> {
  const res = await client.query<OutboxRow>(
    `INSERT INTO outbox_events
     (tenant_id, aggregate_type, aggregate_id, event_type, schema_version, lamport_ts, correlation_id, payload)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb) RETURNING *`,
    [
      input.tenantId,
      input.aggregateType,
      input.aggregateId,
      input.eventType,
      input.schemaVersion ?? 1,
      input.lamportTs ?? 1,
      input.correlationId,
      JSON.stringify(input.payload),
    ]
  );
  return res.rows[0]!;
}

export async function claimUnpublishedOutbox(client: PoolClient, limit = 25): Promise<OutboxRow[]> {
  const res = await client.query<OutboxRow>(
    `SELECT * FROM outbox_events
     WHERE published_at IS NULL
     ORDER BY created_at ASC LIMIT $1 FOR UPDATE SKIP LOCKED`,
    [limit]
  );
  return res.rows;
}

export async function markOutboxPublished(client: PoolClient, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await client.query('UPDATE outbox_events SET published_at = now() WHERE id = ANY($1::uuid[])', [ids]);
}

export async function recordInboxEvent(
  client: PoolClient,
  consumerName: string,
  eventId: string,
  tenantId: string
): Promise<boolean> {
  const res = await client.query(
    `INSERT INTO inbox_processed_events (consumer_name, event_id, tenant_id)
     VALUES ($1, $2, $3) ON CONFLICT (consumer_name, event_id) DO NOTHING`,
    [consumerName, eventId, tenantId]
  );
  return (res.rowCount ?? 0) === 1;
}

export async function listOutboxEvents(client: PoolClient, limit = 50): Promise<OutboxRow[]> {
  const res = await client.query<OutboxRow>(
    'SELECT * FROM outbox_events ORDER BY created_at DESC LIMIT $1',
    [limit]
  );
  return res.rows;
}
