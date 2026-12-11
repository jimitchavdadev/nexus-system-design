import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { withTenantTx } from '@nexus/db';
import { listOutboxEvents } from '../repositories/outbox.repo.js';
import { relayOutboxBatch } from '../services/outbox.service.js';

export function registerOutboxRoutes(
  app: FastifyInstance,
  pool: Pool,
  requireAdmin: (req: any) => Promise<void>
): void {
  app.get('/api/v1/admin/outbox', { preHandler: requireAdmin }, async (req) => {
    const items = await withTenantTx(pool, req.auth!.tenantId, (c) => listOutboxEvents(c, 50));
    return { items };
  });

  app.post('/api/v1/admin/outbox/relay', { preHandler: requireAdmin }, async (req) => {
    return relayOutboxBatch(pool, req.auth!.tenantId, async () => undefined);
  });
}
