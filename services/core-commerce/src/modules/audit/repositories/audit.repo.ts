import type { PoolClient } from 'pg';

export interface AuditInput {
  tenantId: string;
  actorId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  correlationId: string;
  metadata?: Record<string, unknown>;
}

export async function insertAuditLog(client: PoolClient, input: AuditInput): Promise<void> {
  await client.query(
    `INSERT INTO audit_logs (tenant_id, actor_id, action, resource_type, resource_id, correlation_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      input.tenantId,
      input.actorId,
      input.action,
      input.resourceType,
      input.resourceId,
      input.correlationId,
      JSON.stringify(input.metadata ?? {}),
    ]
  );
}

export async function listAuditLogs(client: PoolClient, limit = 50) {
  const res = await client.query(
    `SELECT id, actor_id, action, resource_type, resource_id, correlation_id, metadata, created_at
     FROM audit_logs ORDER BY created_at DESC LIMIT $1`,
    [limit]
  );
  return res.rows;
}
