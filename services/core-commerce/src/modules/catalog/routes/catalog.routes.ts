import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { ConflictError, ValidationError } from '@nexus/shared-types';
import { withTenantTx } from '@nexus/db';
import { insertAuditLog } from '../../audit/index.js';
import { initStockInTx } from '../../inventory/index.js';
import * as repo from '../repositories/catalog.repo.js';

const createProductSchema = z.object({
  storeId: z.string().uuid(),
  title: z.string().min(2).max(160),
  description: z.string().max(1000).default(''),
  category: z.string().min(2).max(64),
  priceCents: z.number().int().positive(),
  currency: z.string().length(3).default('USD'),
  skuCode: z.string().min(2).max(64),
  initialStock: z.number().int().min(0).default(0),
});

export function registerCatalogRoutes(
  app: FastifyInstance,
  pool: Pool,
  requireAuth: (req: any) => Promise<void>,
  requireRetailerOrAdmin: (req: any) => Promise<void>
): void {
  app.get('/api/v1/stores', { preHandler: requireAuth }, async (req) => {
    const items = await withTenantTx(pool, req.auth!.tenantId, (c) => repo.listStores(c));
    return { items };
  });

  app.post('/api/v1/stores', { preHandler: requireRetailerOrAdmin }, async (req, reply) => {
    const body = z.object({ name: z.string().min(2).max(120) }).safeParse(req.body);
    if (!body.success) throw new ValidationError('Invalid store name');
    const store = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      repo.createStore(c, req.auth!.tenantId, req.auth!.userId, body.data.name)
    );
    return reply.status(201).send({ store });
  });

  app.get('/api/v1/products', { preHandler: requireAuth }, async (req) => {
    const q = req.query as { category?: string; search?: string };
    const items = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      repo.listActiveProducts(c, q.category, q.search)
    );
    return { items };
  });

  app.post('/api/v1/products', { preHandler: requireRetailerOrAdmin }, async (req, reply) => {
    const parsed = createProductSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError('Invalid product payload', parsed.error.flatten());
    const d = parsed.data;
    const product = await withTenantTx(pool, req.auth!.tenantId, async (c) => {
      const created = await repo.insertProduct(c, {
        tenantId: req.auth!.tenantId, storeId: d.storeId, title: d.title,
        description: d.description, category: d.category, priceCents: d.priceCents, currency: d.currency,
      });
      await initStockInTx(c, req.auth!.tenantId, created.id, d.skuCode, d.initialStock);
      await insertAuditLog(c, {
        tenantId: req.auth!.tenantId, actorId: req.auth!.userId, action: 'PRODUCT_CREATED',
        resourceType: 'product', resourceId: created.id, correlationId: req.correlationId,
        metadata: { priceCents: d.priceCents, initialStock: d.initialStock },
      });
      return created;
    });
    return reply.status(201).send({ product });
  });

  app.patch('/api/v1/products/:id/price', { preHandler: requireRetailerOrAdmin }, async (req) => {
    const { id } = req.params as { id: string };
    const body = z.object({ priceCents: z.number().int().positive(), version: z.number().int().positive() }).safeParse(req.body);
    if (!body.success) throw new ValidationError('Invalid price update payload');
    const updated = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      repo.updateProductPrice(c, id, body.data.priceCents, body.data.version)
    );
    if (!updated) throw new ConflictError('VERSION_CONFLICT', 'Product not found or version stale');
    return { product: updated };
  });
}
