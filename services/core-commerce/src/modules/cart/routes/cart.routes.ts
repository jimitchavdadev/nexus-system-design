import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { NotFoundError, ValidationError } from '@nexus/shared-types';
import { withTenantTx } from '@nexus/db';
import { findProductsByIds } from '../../catalog/index.js';
import * as repo from '../repositories/cart.repo.js';

export function registerCartRoutes(
  app: FastifyInstance,
  pool: Pool,
  requireAuth: (req: any) => Promise<void>
): void {
  app.get('/api/v1/cart', { preHandler: requireAuth }, async (req) => {
    const items = await withTenantTx(pool, req.auth!.tenantId, (c) => repo.listCartItems(c, req.auth!.userId));
    return { items };
  });

  app.put('/api/v1/cart/items', { preHandler: requireAuth }, async (req) => {
    const body = z.object({ productId: z.string().uuid(), qty: z.number().int().positive() }).safeParse(req.body);
    if (!body.success) throw new ValidationError('Invalid cart item payload');
    const item = await withTenantTx(pool, req.auth!.tenantId, async (c) => {
      const products = await findProductsByIds(c, [body.data.productId]);
      if (products.length === 0) throw new NotFoundError('Product');
      return repo.upsertCartItem(c, req.auth!.tenantId, req.auth!.userId, body.data.productId, body.data.qty);
    });
    return { item };
  });

  app.delete('/api/v1/cart/items/:productId', { preHandler: requireAuth }, async (req, reply) => {
    const { productId } = req.params as { productId: string };
    await withTenantTx(pool, req.auth!.tenantId, (c) => repo.deleteCartItem(c, req.auth!.userId, productId));
    return reply.status(204).send();
  });
}
