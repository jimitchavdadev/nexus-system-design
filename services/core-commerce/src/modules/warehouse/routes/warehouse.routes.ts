import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { ConflictError, ValidationError } from '@nexus/shared-types';
import { withTenantTx } from '@nexus/db';
import * as repo from '../repositories/warehouse.repo.js';

export function registerWarehouseRoutes(
  app: FastifyInstance,
  pool: Pool,
  requireAuth: (req: any) => Promise<void>,
  requireRetailerOrAdmin: (req: any) => Promise<void>
): void {
  app.get('/api/v1/warehouses', { preHandler: requireAuth }, async (req) => {
    const items = await withTenantTx(pool, req.auth!.tenantId, (c) => repo.listWarehouses(c));
    return { items };
  });

  app.post('/api/v1/warehouses', { preHandler: requireRetailerOrAdmin }, async (req, reply) => {
    const body = z
      .object({
        name: z.string().min(2),
        region: z.string().default('local-east'),
        lat: z.number().default(12.9716),
        lng: z.number().default(77.5946),
      })
      .safeParse(req.body);
    if (!body.success) throw new ValidationError('Invalid warehouse payload');
    const wh = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      repo.createWarehouse(c, req.auth!.tenantId, body.data.name, body.data.region, body.data.lat, body.data.lng)
    );
    return reply.status(201).send({ warehouse: wh });
  });

  app.get('/api/v1/warehouses/batches', { preHandler: requireAuth }, async (req) => {
    const items = await withTenantTx(pool, req.auth!.tenantId, (c) => repo.listBatches(c));
    return { items };
  });

  app.post('/api/v1/warehouses/batches', { preHandler: requireRetailerOrAdmin }, async (req, reply) => {
    const body = z
      .object({
        warehouseId: z.string().uuid(),
        productId: z.string().uuid(),
        batchCode: z.string().min(2),
        binCode: z.string().default('A-01'),
        qty: z.number().int().positive(),
      })
      .safeParse(req.body);
    if (!body.success) throw new ValidationError('Invalid batch payload');
    const batch = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      repo.upsertBatch(c, { tenantId: req.auth!.tenantId, ...body.data })
    );
    return reply.status(201).send({ batch });
  });

  app.post('/api/v1/warehouses/transfers', { preHandler: requireRetailerOrAdmin }, async (req, reply) => {
    const body = z
      .object({
        fromWarehouseId: z.string().uuid(),
        toWarehouseId: z.string().uuid(),
        productId: z.string().uuid(),
        qty: z.number().int().positive(),
      })
      .safeParse(req.body);
    if (!body.success) throw new ValidationError('Invalid transfer payload');
    try {
      const transfer = await withTenantTx(pool, req.auth!.tenantId, (c) =>
        repo.executeStockTransfer(c, { tenantId: req.auth!.tenantId, ...body.data })
      );
      return reply.status(201).send({ transfer });
    } catch (err) {
      throw new ConflictError('TRANSFER_FAILED', (err as Error).message);
    }
  });
}
