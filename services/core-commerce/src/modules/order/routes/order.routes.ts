import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { ValidationError } from '@nexus/shared-types';
import { withTenantTx } from '@nexus/db';
import { listOrders } from '../repositories/order.repo.js';
import { cancelOrder, fulfillOrder } from '../services/order-lifecycle.service.js';
import { placeOrder } from '../services/order.service.js';

const createOrderSchema = z.object({
  items: z.array(z.object({ productId: z.string().uuid(), qty: z.number().int().positive() })).min(1),
  simulatePayment: z.enum(['SUCCEED', 'FAIL']).optional(),
  simulatePostPaymentFailure: z.boolean().optional(),
  clearCart: z.boolean().optional(),
});

export function registerOrderRoutes(
  app: FastifyInstance,
  pool: Pool,
  requireAuth: (req: any) => Promise<void>,
  requireRetailerOrAdmin: (req: any) => Promise<void>
): void {
  app.get('/api/v1/orders', { preHandler: requireAuth }, async (req) => {
    const customerScope = req.auth!.role === 'CUSTOMER' ? req.auth!.userId : undefined;
    const items = await withTenantTx(pool, req.auth!.tenantId, (c) => listOrders(c, customerScope));
    return { items };
  });

  app.post('/api/v1/orders', { preHandler: requireAuth }, async (req, reply) => {
    const idempotencyKey = req.headers['idempotency-key'];
    if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 4) {
      throw new ValidationError('Idempotency-Key header is required');
    }
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError('Invalid order payload', parsed.error.flatten());
    const result = await placeOrder(
      pool,
      req.auth!,
      { ...parsed.data, idempotencyKey },
      req.correlationId
    );
    return reply.status(result.replayed ? 200 : 201).send(result);
  });

  app.post('/api/v1/orders/:id/cancel', { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    return cancelOrder(pool, req.auth!, id, req.correlationId);
  });

  app.post('/api/v1/orders/:id/fulfill', { preHandler: requireRetailerOrAdmin }, async (req) => {
    const { id } = req.params as { id: string };
    return fulfillOrder(pool, req.auth!, id, req.correlationId);
  });
}
