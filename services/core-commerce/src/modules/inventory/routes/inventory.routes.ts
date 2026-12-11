import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { ConflictError, ValidationError } from '@nexus/shared-types';
import { withTenantTx } from '@nexus/db';
import { insertAuditLog } from '../../audit/index.js';
import { adjustOnHand, listInventory } from '../repositories/inventory.repo.js';

export function registerInventoryRoutes(
  app: FastifyInstance,
  pool: Pool,
  requireAuth: (req: any) => Promise<void>,
  requireRetailerOrAdmin: (req: any) => Promise<void>
): void {
  app.get('/api/v1/inventory', { preHandler: requireAuth }, async (req) => {
    const items = await withTenantTx(pool, req.auth!.tenantId, (c) => listInventory(c));
    return { items };
  });

  app.post('/api/v1/inventory/:productId/adjust', { preHandler: requireRetailerOrAdmin }, async (req) => {
    const { productId } = req.params as { productId: string };
    const body = z.object({ delta: z.number().int().refine((n) => n !== 0) }).safeParse(req.body);
    if (!body.success) throw new ValidationError('delta must be a non-zero integer');

    const item = await withTenantTx(pool, req.auth!.tenantId, async (c) => {
      const updated = await adjustOnHand(c, productId, body.data.delta);
      if (!updated) throw new ConflictError('STOCK_CONSTRAINT', 'Adjustment violates reserved or non-negative bounds');
      await insertAuditLog(c, {
        tenantId: req.auth!.tenantId, actorId: req.auth!.userId, action: 'INVENTORY_ADJUSTED',
        resourceType: 'inventory', resourceId: updated.id, correlationId: req.correlationId,
        metadata: { productId, delta: body.data.delta, onHand: updated.on_hand },
      });
      return updated;
    });
    return { item };
  });
}
