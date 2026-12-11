import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { withTenantTx } from '@nexus/db';
import { listAuditLogs } from '../repositories/audit.repo.js';

export function registerAuditRoutes(
  app: FastifyInstance,
  pool: Pool,
  requireAdmin: (req: any) => Promise<void>
): void {
  app.get('/api/v1/admin/audit-logs', { preHandler: requireAdmin }, async (req) => {
    const rows = await withTenantTx(pool, req.auth!.tenantId, (c) => listAuditLogs(c, 100));
    return { items: rows };
  });
}
