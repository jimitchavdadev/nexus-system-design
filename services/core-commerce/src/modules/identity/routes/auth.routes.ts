import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { ValidationError } from '@nexus/shared-types';
import { withTx } from '@nexus/db';
import type { AppConfig } from '../../../config.js';
import { createTenant, findTenantBySlug } from '../repositories/identity.repo.js';
import { loginUser, registerUser, rotateRefreshToken } from '../services/auth.service.js';

const registerSchema = z.object({
  tenantSlug: z.string().min(2).max(50),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  fullName: z.string().min(2).max(100),
  role: z.enum(['CUSTOMER', 'RETAILER']).default('CUSTOMER'),
});

const loginSchema = z.object({
  tenantSlug: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(1),
});

export function registerAuthRoutes(
  app: FastifyInstance,
  pool: Pool,
  cfg: AppConfig,
  requireAuth: (req: any) => Promise<void>
): void {
  app.post('/api/v1/auth/register', async (req, reply) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError('Invalid registration payload', parsed.error.flatten());
    const result = await registerUser(pool, cfg, parsed.data, req.correlationId);
    return reply.status(201).send(result);
  });

  app.post('/api/v1/auth/login', async (req) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError('Invalid login payload', parsed.error.flatten());
    return loginUser(pool, cfg, parsed.data, req.correlationId);
  });

  app.post('/api/v1/auth/refresh', async (req) => {
    const body = z.object({ refreshToken: z.string().min(10) }).safeParse(req.body);
    if (!body.success) throw new ValidationError('refreshToken is required');
    return rotateRefreshToken(pool, cfg, body.data.refreshToken);
  });

  app.get('/api/v1/auth/me', { preHandler: requireAuth }, async (req) => ({ user: req.auth }));

  app.get('/api/v1/tenants/:slug', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const tenant = await withTx(pool, (c) => findTenantBySlug(c, slug));
    if (!tenant) return reply.status(404).send({ error: 'Tenant not found' });
    return { tenant };
  });

  app.post('/api/v1/tenants', async (req, reply) => {
    const body = z.object({ slug: z.string().min(2), name: z.string().min(2) }).safeParse(req.body);
    if (!body.success) throw new ValidationError('Invalid tenant payload');
    const tenant = await withTx(pool, (c) => createTenant(c, body.data.slug, body.data.name));
    return reply.status(201).send({ tenant });
  });
}
