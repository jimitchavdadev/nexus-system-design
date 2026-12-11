import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { NotFoundError, ValidationError } from '@nexus/shared-types';
import { withTenantTx } from '@nexus/db';
import * as repo from '../repositories/sharing.repo.js';

export function registerSharingRoutes(
  app: FastifyInstance,
  pool: Pool,
  requireAuth: (req: any) => Promise<void>
): void {
  app.post('/api/v1/short-links', { preHandler: requireAuth }, async (req, reply) => {
    const body = z.object({ targetPath: z.string().startsWith('/') }).safeParse(req.body);
    if (!body.success) throw new ValidationError('targetPath must start with /');
    const code = randomBytes(4).toString('base64url');
    const link = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      repo.insertShortLink(c, req.auth!.tenantId, code, body.data.targetPath, req.auth!.userId)
    );
    return reply.status(201).send({ link });
  });

  app.get('/api/v1/short-links/:code', { preHandler: requireAuth }, async (req) => {
    const { code } = req.params as { code: string };
    const link = await withTenantTx(pool, req.auth!.tenantId, (c) => repo.resolveAndIncrementLink(c, code));
    if (!link) throw new NotFoundError('Short link');
    return { link };
  });

  app.post('/api/v1/docs/share', { preHandler: requireAuth }, async (req, reply) => {
    const body = z
      .object({
        title: z.string().min(2).max(120),
        docType: z.enum(['INVOICE', 'REPORT', 'NOTE']),
        content: z.string().min(1).max(20000),
        ttlMinutes: z.number().int().min(1).max(10080).default(60),
      })
      .safeParse(req.body);
    if (!body.success) throw new ValidationError('Invalid shared document payload');
    const doc = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      repo.insertSharedDoc(c, { tenantId: req.auth!.tenantId, createdBy: req.auth!.userId, ...body.data })
    );
    return reply.status(201).send({ doc });
  });

  app.get('/api/v1/docs/share/:id', { preHandler: requireAuth }, async (req) => {
    const { id } = req.params as { id: string };
    const doc = await withTenantTx(pool, req.auth!.tenantId, (c) => repo.findActiveSharedDoc(c, id));
    if (!doc) throw new NotFoundError('Shared document or expired');
    return { doc };
  });

  app.get('/api/v1/contacts', { preHandler: requireAuth }, async (req) => {
    const items = await withTenantTx(pool, req.auth!.tenantId, (c) => repo.listContacts(c, req.auth!.userId));
    return { items };
  });

  app.post('/api/v1/contacts', { preHandler: requireAuth }, async (req, reply) => {
    const body = z
      .object({
        name: z.string().min(2),
        phone: z.string().default(''),
        addressLine: z.string().default(''),
        contactType: z.enum(['CUSTOMER_ADDRESS', 'SUPPLIER', 'PARTNER']),
      })
      .safeParse(req.body);
    if (!body.success) throw new ValidationError('Invalid contact payload');
    const contact = await withTenantTx(pool, req.auth!.tenantId, (c) =>
      repo.insertContact(c, { tenantId: req.auth!.tenantId, ownerId: req.auth!.userId, ...body.data })
    );
    return reply.status(201).send({ contact });
  });
}
