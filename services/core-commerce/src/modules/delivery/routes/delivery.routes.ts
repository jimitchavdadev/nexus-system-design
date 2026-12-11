import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { NotFoundError, ValidationError } from '@nexus/shared-types';
import { withTenantTx } from '@nexus/db';
import * as repo from '../repositories/delivery.repo.js';
import { assignBestCourierInTx } from '../services/delivery.service.js';

export function registerDeliveryRoutes(
  app: FastifyInstance,
  pool: Pool,
  requireAuth: (req: any) => Promise<void>,
  requireRetailerOrAdmin: (req: any) => Promise<void>
): void {
  app.get('/api/v1/couriers', { preHandler: requireAuth }, async (req) => {
    const items = await withTenantTx(pool, req.auth!.tenantId, (c) => repo.listCouriers(c));
    return { items };
  });

  app.post('/api/v1/couriers', { preHandler: requireRetailerOrAdmin }, async (req, reply) => {
    const body = z
      .object({ name: z.string().min(2), lat: z.number().default(12.9716), lng: z.number().default(77.5946) })
      .safeParse(req.body);
    if (!body.success) throw new ValidationError('Invalid courier payload');
    const courier = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      repo.insertCourier(c, req.auth!.tenantId, body.data.name, body.data.lat, body.data.lng)
    );
    return reply.status(201).send({ courier });
  });

  app.patch('/api/v1/couriers/:id/location', { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const body = z.object({ lat: z.number(), lng: z.number(), available: z.boolean() }).safeParse(req.body);
    if (!body.success) throw new ValidationError('Invalid location payload');
    const courier = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      repo.updateCourierLocation(c, id, body.data.lat, body.data.lng, body.data.available)
    );
    if (!courier) throw new NotFoundError('Courier');
    return { courier };
  });

  app.get('/api/v1/deliveries', { preHandler: requireAuth }, async (req) => {
    const items = await withTenantTx(pool, req.auth!.tenantId, (c) => repo.listDeliveries(c));
    return { items };
  });

  app.post('/api/v1/deliveries/assign', { preHandler: requireRetailerOrAdmin }, async (req, reply) => {
    const body = z
      .object({
        orderId: z.string().uuid(),
        pickupLat: z.number().default(12.9716),
        pickupLng: z.number().default(77.5946),
        priority: z.number().int().min(1).max(5).default(1),
      })
      .safeParse(req.body);
    if (!body.success) throw new ValidationError('Invalid assignment payload');
    const result = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      assignBestCourierInTx(c, req.auth!.tenantId, body.data.orderId, body.data.pickupLat, body.data.pickupLng, body.data.priority)
    );
    return reply.status(201).send(result);
  });

  app.post('/api/v1/deliveries/:id/status', { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const body = z
      .object({ status: z.enum(['PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'FAILED']), podHash: z.string().optional() })
      .safeParse(req.body);
    if (!body.success) throw new ValidationError('Invalid delivery status');
    const delivery = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      repo.updateDeliveryStatus(c, id, body.data.status, body.data.podHash)
    );
    if (!delivery) throw new NotFoundError('Delivery');
    return { delivery };
  });
}
